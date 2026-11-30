import { describe, expect, it, vi } from "vitest";

import { createLookups } from "../src/lookups";
import { routeQuery } from "../src/route";

// Each kind goes to its own request, and nothing typed for a receipt ever asks for that receipt's status: the
// receipt page alone answers it, behind its guards.

const memory = () => {
  const m: Record<string, unknown> = {};
  return { get: async (k: string) => ({ [k]: m[k] }), set: async (items: Record<string, unknown>) => void Object.assign(m, items) };
};

function answering(byPath: Record<string, { status?: number; body: unknown }>) {
  return vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    const hit = byPath[path];
    if (!hit) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(hit.body), { status: hit.status ?? 200 });
  });
}

const blockBody = {
  data: { block: "IOE09123", forms: [{ form: "I-485", counted: 812, groups: { approved: { share: 0.12 }, waiting: { share: 0.74 } } }] },
  meta: { source: "sample", asOf: "2026-11-28", url: "https://permtracker.app/uscis-receipt-blocks/IOE09123" },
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

  it("reads a receipt from its number, asks only for its block's figures, and stands without them", async () => {
    const fetch = answering({ "/api/extension/block": { body: blockBody } });
    const lookups = createLookups({ fetch, store: memory(), version: "2.0.0" });
    const a = await lookups.ask(routeQuery("IOE0912345678"));
    expect(a.ok && a.view.rows.map((r) => r.label)).toContain("I-485 in IOE09123");
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["https://permtracker.app/api/extension/block?block=IOE09123"]);

    const down = answering({ "/api/extension/block": { status: 503, body: { error: { message: "down" } } } });
    const b = await createLookups({ fetch: down, store: memory(), version: "2.0.0" }).ask(routeQuery("IOE0912345678"));
    expect(b.ok && b.view.title).toBe("IOE0912345678");
  });

  it("asks the employer lookup for a name, and says a refusal in its own words", async () => {
    const fetch = answering({ "/v1/lookup/employer": { status: 429, body: { error: { message: "This address has made 60 lookups this minute." } } } });
    const a = await createLookups({ fetch, store: memory(), version: "2.0.0" }).ask(routeQuery("Acme Corp"));
    expect(a).toEqual({ ok: false, message: "This address has made 60 lookups this minute." });
  });

  it("refuses a link that isn't permtracker.app", async () => {
    const fetch = answering({ "/api/extension/block": { body: { ...blockBody, meta: { ...blockBody.meta, url: "https://evil.example/" } } } });
    const a = await createLookups({ fetch, store: memory(), version: "2.0.0" }).ask(routeQuery("IOE09123"));
    expect(a.ok).toBe(false);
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
