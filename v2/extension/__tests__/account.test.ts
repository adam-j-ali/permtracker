import { describe, expect, it, vi } from "vitest";

import { accountView, changeAlert, connectUrl, loadAccount, parseAccount, savedToken, tokenFromRedirect, whenWords } from "../src/account";

const ID = "abcdefghijklmnopabcdefghijklmnop";
const TOKEN = `pt_ext_${"Ab1".repeat(13)}x`;

describe("signing in", () => {
  it("opens the site's own page for this extension", () => {
    expect(connectUrl(ID)).toBe(`https://permtracker.app/settings/extension?connect=${ID}`);
  });

  it("takes the token only from Chrome's address for this extension", () => {
    expect(tokenFromRedirect(`https://${ID}.chromiumapp.org/connected#token=${TOKEN}`, ID)).toEqual({ ok: true, token: TOKEN });
    expect(tokenFromRedirect(`https://${ID}.chromiumapp.org/connected#error=cancelled`, ID)).toEqual({ ok: false, message: "Sign-in was cancelled." });
    expect(tokenFromRedirect(`https://${"p".repeat(32)}.chromiumapp.org/connected#token=${TOKEN}`, ID).ok).toBe(false);
    expect(tokenFromRedirect(`https://${ID}.chromiumapp.org/connected#token=pt_live_x`, ID).ok).toBe(false);
    expect(tokenFromRedirect(undefined, ID).ok).toBe(false);
  });

  it("reads a saved token, and ignores anything that isn't one", async () => {
    const store = (v: unknown) => ({ get: async () => ({ "pt-session": v }), set: vi.fn(), remove: vi.fn() });
    expect(await savedToken(store(TOKEN))).toBe(TOKEN);
    expect(await savedToken(store("nope"))).toBeNull();
  });
});

const CASE = {
  id: "c1",
  employer: "Acme Corp",
  position: "Engineer",
  beneficiary: "Client 7",
  caseNumber: "G-100-26001-123456",
  stage: "I-485",
  progress: "Filed",
  open: true,
  sample: false,
  dolStatus: "CERTIFIED",
  dolStatusFinal: true,
  watching: true,
  watchable: true,
  nextDeadline: { label: "RFE response due", date: "2026-12-03", daysUntil: 4 },
  receipts: [{ form: "I-485", receipt: "IOE0000000012" }],
  bulletinLine: { category: "EB2", country: "india" },
};

const ACCOUNT = {
  email: "a@example.com",
  audience: "practice",
  totalCases: 1,
  truncated: false,
  cases: [CASE],
  receipts: [
    {
      receipt: "IOE0000000012",
      url: "https://permtracker.app/uscis-case-status?receipt=IOE0000000012",
      form: "I-485",
      seen: { status: "Case Was Received", group: "waiting", word: "Waiting", tint: "wait", since: "2026-06-02", checked: "2026-11-28" },
      block: { block: "IOE00000", url: "https://permtracker.app/uscis-receipt-blocks/IOE00000" },
      month: { month: "2026-05", counted: 812, approved: 0.12, waiting: 0.74 },
    },
  ],
  bulletin: {
    "EB2:india": { category: "EB2", country: "india", name: "EB-2, India", month: "2026-12", finalAction: "01FEB13", datesForFiling: "C", previous: null },
  },
  alerts: {
    email: "a@example.com",
    caseAlerts: [{ id: "a1", caseNumber: "G-100-26001-654321", confirmed: true, closed: false, active: true }],
    uscisAlerts: [{ id: "u1", receipt: "IOE0000000012", confirmed: false, active: true, status: null, checkedAt: null, notFound: false }],
    bulletinAlerts: [],
    employerAlerts: [],
    blockAlerts: [],
    queueAlerts: [],
  },
};

describe("the account", () => {
  it("refuses an answer whose cases it can't read, and drops a receipt whose link isn't the site's", () => {
    expect(parseAccount({ ...ACCOUNT, cases: [{ ...CASE, open: "yes" }] })).toBeNull();
    const a = parseAccount({ ...ACCOUNT, receipts: [{ ...ACCOUNT.receipts[0], url: "https://example.com/x" }] });
    expect(a?.receipts).toEqual([]);
  });

  it("shows an attorney's list with each person, the next deadline, receipts and the bulletin line", () => {
    const v = accountView(parseAccount(ACCOUNT)!);
    expect(v.side).toBe("practice");
    const card = v.cards[0]!;
    expect(card.title).toBe("Client 7, Acme Corp");
    expect(card.status).toEqual({ text: "DOL: Certified", tint: "good" });
    expect(card.next).toEqual({ text: "RFE response due: Dec 3, 2026, in 4 days", urgent: true });
    expect(card.receipts[0]).toMatchObject({ status: { text: "Waiting", tint: "wait" } });
    expect(card.receipts[0]!.detail).toBe(
      "Case Was Received, since Jun 2, 2026; checked Nov 28, 2026. Received May 2026: 12% of that month's I-485 cases approved, 74% waiting",
    );
    expect(card.bulletin).toBe("EB-2, India: final action Feb 1, 2013, dates for filing Current in the December 2026 bulletin");
    expect(card.link.href).toBe("https://permtracker.app/cases/c1");
    // The priority date only when the server sends one.
    expect(card.priority).toBeNull();
    const kept = accountView(parseAccount({ ...ACCOUNT, cases: [{ ...CASE, priorityDate: "Mar 3, 2019, kept from an earlier approved I-140" }] })!);
    expect(kept.cards[0]!.priority).toBe("Priority date Mar 3, 2019, kept from an earlier approved I-140");
    expect(v.alerts?.map((a) => a.label)).toEqual(["Case G-100-26001-654321", "Receipt IOE0000000012"]);
  });

  it("shows someone waiting on their own case its next step once no deadline is ahead", () => {
    const v = accountView(parseAccount({ ...ACCOUNT, audience: "own-case", cases: [{ ...CASE, beneficiary: null, nextDeadline: null }] })!);
    expect(v.side).toBe("own");
    expect(v.heading).toBe("Your case");
    expect(v.cards[0]!.title).toBe("Acme Corp");
    expect(v.cards[0]!.next?.text).toMatch(/I-140/);
  });

  it("asks for the address to be confirmed before showing alerts", () => {
    expect(accountView(parseAccount({ ...ACCOUNT, alerts: null })!).alertsNote).toMatch(/Confirm your account's email address/);
  });

  it("says when a deadline falls in words", () => {
    expect([whenWords(0), whenWords(1), whenWords(12), whenWords(-1), whenWords(-3)]).toEqual([
      "today",
      "in 1 day",
      "in 12 days",
      "1 day overdue",
      "3 days overdue",
    ]);
  });
});

describe("requests", () => {
  it("sends the token as Authorization, never in the address, and reads the account", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ data: ACCOUNT, meta: { source: "x", asOf: null, url: "https://permtracker.app/dashboard" } })));
    const r = await loadAccount({ fetch, version: "2.0.0" }, TOKEN);
    expect(r.ok).toBe(true);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://permtracker.app/api/extension/account");
    expect(url).not.toContain(TOKEN);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(init.credentials).toBe("omit");
  });

  it("passes a refusal's own words through, and a signed-out answer as 401", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ data: { ok: false, message: "That case isn't in this account." } }), { status: 422 }));
    expect(await changeAlert({ fetch, version: "2.0.0" }, TOKEN, { do: "saved", caseId: "x", enabled: true })).toEqual({
      ok: false,
      message: "That case isn't in this account.",
      status: 422,
    });
    const out = vi.fn(async () => new Response(JSON.stringify({ error: { message: "This browser is signed out." } }), { status: 401 }));
    expect(await loadAccount({ fetch: out, version: "2.0.0" }, TOKEN)).toEqual({ ok: false, message: "This browser is signed out.", status: 401 });
  });
});
