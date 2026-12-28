import { describe, expect, it, vi } from "vitest";

import { createLookups } from "../src/lookups";
import { routeQuery } from "../src/route";

// Each kind goes to its own request. A typed receipt's status is asked for only by a signed-in browser, only once its
// switch is on (typedReceipt.ts), and only in a POST's body with the browser's token; otherwise the receipt page
// answers it, behind its guards.

const memory = () => {
  const m: Record<string, unknown> = {};
  return { get: async (k: string) => ({ [k]: m[k] }), set: async (items: Record<string, unknown>) => void Object.assign(m, items) };
};

function answering(byPath: Record<string, { status?: number; body: unknown }>) {
  return vi.fn(async (url: string, _init?: RequestInit) => {
    const path = new URL(url).pathname;
    const hit = byPath[path];
    if (!hit) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(hit.body), { status: hit.status ?? 200 });
  });
}

const blockBody = {
  data: { block: "IOE00000", forms: [{ form: "I-485", counted: 812, groups: { approved: { share: 0.12 }, waiting: { share: 0.74 } } }] },
  meta: { source: "sample", asOf: "2026-11-28", url: "https://permtracker.app/uscis-receipt-blocks/IOE00000" },
};

describe("createLookups", () => {
  it("asks the case lookup for a DOL number", async () => {
    const fetch = answering({
      "/api/extension/case": {
        body: {
          data: { caseNumber: "G-100-26045-123456", program: "perm", programName: "PERM", status: "ANALYST REVIEW", isFinal: false },
          meta: { source: "DOL", asOf: null, url: "https://permtracker.app/perm-case-status?case=G-100-26045-123456" },
        },
      },
    });
    const a = await createLookups({ fetch, store: memory(), version: "2.0.0" }).ask(routeQuery("G-100-26045-123456"));
    expect(a.ok && a.view.kicker).toBe("PERM");
    expect(fetch.mock.calls[0]![0]).toBe("https://permtracker.app/api/extension/case?number=G-100-26045-123456");
  });

  it("asks for figures by name, one paragraph a line, and refuses a link off the site", async () => {
    const body = { data: { kind: "premium", title: "Premium processing for the I-140", lines: ["15 business days."], page: "Premium processing" }, meta: { source: "x", asOf: null, url: "https://permtracker.app/premium-processing" } };
    const fetch = answering({ "/api/extension/figures": { body } });
    const a = await createLookups({ fetch, store: memory(), version: "2.0.0" }).ask(routeQuery("premium I-140"));
    expect(a.ok && a.view).toMatchObject({ kicker: "Premium processing", lines: ["15 business days."], links: [{ text: "Premium processing" }] });
    expect(fetch.mock.calls[0]![0]).toBe("https://permtracker.app/api/extension/figures?kind=premium&q=I-140");
    const bad = answering({ "/api/extension/figures": { body: { ...body, meta: { ...body.meta, url: "https://example.com/" } } } });
    expect((await createLookups({ fetch: bad, store: memory(), version: "2.0.0" }).ask(routeQuery("premium I-140"))).ok).toBe(false);
  });

  it("reads a receipt from its number, asks only for its block's figures, and stands without them", async () => {
    const fetch = answering({ "/api/extension/block": { body: blockBody } });
    const lookups = createLookups({ fetch, store: memory(), version: "2.0.0" });
    const a = await lookups.ask(routeQuery("IOE0000000012"));
    expect(a.ok && a.view.rows.map((r) => r.label)).toContain("I-485 in IOE00000");
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["https://permtracker.app/api/extension/block?block=IOE00000"]);

    const down = answering({ "/api/extension/block": { status: 503, body: { error: { message: "down" } } } });
    const b = await createLookups({ fetch: down, store: memory(), version: "2.0.0" }).ask(routeQuery("IOE0000000012"));
    expect(b.ok && b.view.title).toBe("IOE0000000012");
  });

  describe("a typed receipt's own status", () => {
    const TOKEN = `pt_ext_${"a".repeat(40)}`;
    const typedBody = (seen: unknown, extra: Record<string, unknown> = {}) => ({
      data: {
        receipt: "IOE0000000012",
        url: "https://permtracker.app/uscis-case-status?receipt=IOE0000000012",
        form: "I-485",
        seen,
        block: null,
        month: null,
        joined: "held",
        left: 42,
        ...extra,
      },
      meta: { source: "sample", asOf: null, url: "https://permtracker.app/uscis-case-status?receipt=IOE0000000012" },
    });
    const SEEN = { status: "Case Was Received", group: "waiting", word: "Waiting", tint: "wait", since: "2026-06-02", checked: "2026-11-28" };

    it("never asks for it signed out, or while its switch is off, and says signing in shows it here", async () => {
      const fetch = answering({ "/api/extension/block": { body: blockBody } });
      const out = await createLookups({ fetch, store: memory(), version: "2.0.0", token: () => null, typedStatus: true }).ask(routeQuery("IOE0000000012"));
      expect(out.ok && out.view.notice?.text).toContain("sign in to see it here");
      const off = await createLookups({ fetch, store: memory(), version: "2.0.0", token: () => TOKEN, typedStatus: false }).ask(routeQuery("IOE0000000012"));
      expect(off.ok && off.view.notice?.text).not.toContain("sign in");
      expect(fetch.mock.calls.map((c) => new URL(c[0] as string).pathname)).toEqual(["/api/extension/block", "/api/extension/block"]);
    });

    it("signed in, asks in a POST's body with the token, and shows the site's word and colour, USCIS's words and the days", async () => {
      const fetch = answering({ "/api/extension/block": { body: blockBody }, "/api/extension/receipt": { body: typedBody(SEEN) } });
      const a = await createLookups({ fetch, store: memory(), version: "2.0.0", token: () => TOKEN, typedStatus: true }).ask(routeQuery("ioe 0000000012"));
      const call = fetch.mock.calls.find((c) => new URL(c[0] as string).pathname === "/api/extension/receipt")!;
      const init = call[1]!;
      expect(call[0]).toBe("https://permtracker.app/api/extension/receipt");
      expect(init.method).toBe("POST");
      expect(init.body).toBe(JSON.stringify({ receipt: "IOE0000000012" }));
      expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
      if (!a.ok) throw new Error(a.message);
      expect(a.view.status).toEqual({ text: "Waiting", tint: "wait" });
      expect(a.view.rows).toContainEqual({ label: "USCIS says", value: "Case Was Received" });
      expect(a.view.rows).toContainEqual({ label: "At this status since", value: "Jun 2, 2026" });
      expect(a.view.rows.map((r) => r.label)).toContain("I-485 in IOE00000");
      expect(a.view.asOf).toBe("Last checked by our sample on Nov 28, 2026");
      expect(a.view.links[0]).toEqual({ href: "https://permtracker.app/uscis-case-status?receipt=IOE0000000012", text: "See this receipt's page" });
    });

    it("says a number the sample hasn't read is queued and when it usually shows", async () => {
      const fetch = answering({ "/api/extension/receipt": { body: typedBody(null, { joined: "added", left: 3 }) } });
      const a = await createLookups({ fetch, store: memory(), version: "2.0.0", token: () => TOKEN, typedStatus: true }).ask(routeQuery("IOE0000000012"));
      if (!a.ok) throw new Error(a.message);
      expect(a.view.status).toEqual({ text: "Queued", tint: "flat" });
      expect(a.view.notice?.text).toContain("within about 20 minutes");
      expect(a.view.asOf).toBe("3 receipt lookups left today.");
    });

    it("falls back to the number's own reading with the refusal's words, and forgets a signed-out token", async () => {
      const busy = answering({
        "/api/extension/receipt": { status: 429, body: { error: { message: "This account has looked up 50 receipts in the last 24 hours." } } },
      });
      const a = await createLookups({ fetch: busy, store: memory(), version: "2.0.0", token: () => TOKEN, typedStatus: true }).ask(routeQuery("IOE0000000012"));
      expect(a.ok && a.view.notice).toEqual({ text: "This account has looked up 50 receipts in the last 24 hours.", tone: "caution" });
      expect(a.ok && a.view.status).toBeUndefined();

      const out = answering({ "/api/extension/receipt": { status: 401, body: { error: { message: "Signed out." } } } });
      const b = await createLookups({ fetch: out, store: memory(), version: "2.0.0", token: () => TOKEN, typedStatus: true }).ask(routeQuery("IOE0000000012"));
      expect(b.ok && b.signedOut).toBe(true);
    });

    it("refuses an answer that isn't one, or whose link leaves permtracker.app", async () => {
      const bad = answering({ "/api/extension/receipt": { body: typedBody({ ...SEEN, checked: "yesterday" }) } });
      const a = await createLookups({ fetch: bad, store: memory(), version: "2.0.0", token: () => TOKEN, typedStatus: true }).ask(routeQuery("IOE0000000012"));
      expect(a.ok && a.view.status).toBeUndefined();
      const away = answering({ "/api/extension/receipt": { body: typedBody(SEEN, { url: "https://evil.example/x" }) } });
      const b = await createLookups({ fetch: away, store: memory(), version: "2.0.0", token: () => TOKEN, typedStatus: true }).ask(routeQuery("IOE0000000012"));
      expect(b.ok && b.view.status).toBeUndefined();
    });
  });

  it("asks the employer lookup for a name, and says a refusal in its own words", async () => {
    const fetch = answering({ "/v1/lookup/employer": { status: 429, body: { error: { message: "This address has made 60 lookups this minute." } } } });
    const a = await createLookups({ fetch, store: memory(), version: "2.0.0" }).ask(routeQuery("Acme Corp"));
    expect(a).toEqual({ ok: false, message: "This address has made 60 lookups this minute." });
  });

  it("refuses a link that isn't permtracker.app", async () => {
    const fetch = answering({ "/api/extension/block": { body: { ...blockBody, meta: { ...blockBody.meta, url: "https://evil.example/" } } } });
    const a = await createLookups({ fetch, store: memory(), version: "2.0.0" }).ask(routeQuery("IOE00000"));
    expect(a.ok).toBe(false);
  });

  it("reads an immigration court, and says a refusal in its own words", async () => {
    const url = "https://permtracker.app/immigration-courts/miami-florida";
    const body = { data: { name: "Miami, Florida immigration court", rows: [{ label: "Cases waiting", value: "279,246", note: "the most of 79 courts" }] }, meta: { source: "Justice Department", asOf: "2026-12-01", url } };
    const a = await createLookups({ fetch: answering({ "/api/extension/court": { body } }), store: memory(), version: "2.0.0" }).ask(routeQuery("Miami immigration court"));
    expect(a.ok && a.view).toMatchObject({ kicker: "Immigration court", rows: [{ value: "279,246" }], links: [{ href: url }], asOf: "From the Justice Department's case file, as of Dec 1, 2026" });
    const none = answering({ "/api/extension/court": { status: 404, body: { error: { message: "No immigration court matches that." } } } });
    expect(await createLookups({ fetch: none, store: memory(), version: "2.0.0" }).ask(routeQuery("Atlantis immigration court"))).toEqual({ ok: false, message: "No immigration court matches that." });
  });

  it("reads a bulletin line", async () => {
    const fetch = answering({
      "/api/extension/bulletin": {
        body: {
          data: { category: "EB3", country: "philippines", name: "EB-3, Philippines", month: "2026-12", finalAction: "01JAN23", datesForFiling: "01JAN24", previous: null },
          meta: { source: "State", asOf: "2026-12-01", url: "https://permtracker.app/visa-bulletin/categories/eb3-philippines" },
        },
      },
    });
    const a = await createLookups({ fetch, store: memory(), version: "2.0.0" }).bulletin("EB3", "philippines");
    expect(a.ok && a.view.rows[0]?.value).toBe("Jan 1, 2023");
  });
});
