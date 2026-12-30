import { describe, expect, it, vi } from "vitest";

import { hideLabels, redactBrowserEvent, scrubLog, scrubPrivate, scrubPrivateOnSend } from "../sentryRedact";

/** No email address leaves the browser for Sentry (Nov 4 2026: the signed-in person's address went as the user). */
describe("redactBrowserEvent", () => {
  it("keeps the user's id and drops the address and name", async () => {
    const e = await redactBrowserEvent({ user: { id: "u1", email: "jane@example.test", username: "Jane Doe" } });
    expect(e.user).toEqual({ id: "u1" });
  });

  it("drops the words of a clicked element's label, which can be a case's title", async () => {
    const e = await redactBrowserEvent({
      breadcrumbs: [
        { category: "ui.click", message: 'div.card[aria-label="Jane Doe, "Acme" [EB-2]"] > button#open.btn[aria-label="Open Jane Doe"][type="button"][title="Acme"]' },
        { category: "ui.click", message: 'a.link[aria-label="Jane > Doe"]' },
        { category: "navigation", data: { to: "/cases" } },
      ],
    });
    expect(e.breadcrumbs[0]!.message).toBe('div.card[aria-label] > button#open.btn[aria-label][type="button"][title]');
    expect(e.breadcrumbs[1]!.message).toBe("a.link[aria-label]");
    expect(hideLabels('input[type="text"]')).toBe('input[type="text"]');
  });

  it("replaces every address in the message, exceptions, breadcrumbs, request and extra", async () => {
    const e = await redactBrowserEvent({
      message: "no account for jane@example.test",
      exception: { values: [{ value: "Error: jane@example.test not found" }] },
      breadcrumbs: [{ message: "typed jane@example.test", data: { to: "jane@example.test" } }],
      request: { url: "https://permtracker.app/x?email=jane@example.test" },
      extra: { form: { email: "jane@example.test", n: 3 } },
    });
    const text = JSON.stringify(e);
    expect(text).not.toContain("jane@example.test");
    expect(e.message).toMatch(/^no account for email#[0-9a-f]{6}$/);
    expect(e.extra).toEqual({ form: { email: e.message!.slice("no account for ".length), n: 3 } });
  });

  it("leaves an event with no address alone", async () => {
    const e = await redactBrowserEvent({ message: "Failed to load the calendar" });
    expect(e).toEqual({ message: "Failed to load the calendar" });
  });
});

/**
 * A recruitment record shared by link opens to anyone holding its key (src/app/share), and the Privacy Policy says we
 * keep only a one-way hash of it. Nothing Sentry receives, from the browser or the server, may carry the key.
 */
describe("scrubPrivate", () => {
  const KEY = "q7Zt0Lw_-3fXbV9kR2mN8pS1uY4eH6cJ0aD5gK7iO2s";
  const PATH = `/share/recruitment/${KEY}`;

  it("blanks the key everywhere an event can carry a path, and keeps the rest", () => {
    const e = scrubPrivate({
      message: `couldn't read ${PATH}`,
      transaction: `GET ${PATH}`,
      exception: { values: [{ value: `Error at https://permtracker.app${PATH}?_rsc=1` }] },
      request: { url: `https://permtracker.app${PATH}`, headers: { referer: `https://permtracker.app${PATH}` } },
      // onRequestError's own report (src/instrumentation.ts).
      extra: { method: "GET", path: PATH },
      tags: { routePath: "/share/recruitment/[token]", url: PATH },
      breadcrumbs: [{ category: "navigation", data: { from: "/cases", to: PATH } }],
      contexts: { trace: { data: { "url.full": `https://permtracker.app${PATH}`, "http.target": PATH } } },
      spans: [{ description: `GET ${PATH}`, data: { "url.path": PATH, "url.query": "?_rsc=1" } }],
      level: "error",
      count: 3,
    });
    expect(JSON.stringify(e)).not.toContain(KEY);
    expect(e.request.url).toBe("https://permtracker.app/share/recruitment/redacted");
    expect(e.extra).toEqual({ method: "GET", path: "/share/recruitment/redacted" });
    expect(e.tags.routePath).toBe("/share/recruitment/[token]");
    expect(e.spans[0]!.data["url.query"]).toBe("?_rsc=1");
    expect(e.level).toBe("error");
    expect(e.count).toBe(3);
  });

  it("blanks a key written into another address, encoded", () => {
    const e = scrubPrivate({ message: `next=%2Fshare%2Frecruitment%2F${KEY}` });
    expect(e.message).toBe("next=%2Fshare%2Frecruitment%2Fredacted");
  });

  it("scrubs a log line the same way", () => {
    const log = scrubPrivate({ level: "error", message: `failed ${PATH}`, attributes: { path: PATH } });
    expect(JSON.stringify(log)).not.toContain(KEY);
  });

  it("leaves an event without a key alone, and doesn't loop on one that points at itself", () => {
    expect(scrubPrivate({ message: "Failed to load the calendar", request: { url: "https://permtracker.app/cases" } })).toEqual({
      message: "Failed to load the calendar",
      request: { url: "https://permtracker.app/cases" },
    });
    const looped: Record<string, unknown> = { message: PATH };
    looped.self = looped;
    expect(scrubPrivate(looped).message).toBe("/share/recruitment/redacted");
  });

  it("scrubs a streamed span (Sentry 11's format): its name, attributes and links", () => {
    const span = scrubPrivate({
      name: `GET ${PATH}`,
      is_segment: true,
      attributes: { "url.full": `https://permtracker.app${PATH}`, "http.request.header.referer": [`https://permtracker.app${PATH}`] },
      links: [{ attributes: { "url.path": PATH } }],
    });
    expect(JSON.stringify(span)).not.toContain(KEY);
    expect(span.name).toBe("GET /share/recruitment/redacted");
  });

  it("scrubs a whole envelope as it is sent: its trace header and every item", () => {
    const on = vi.fn();
    scrubPrivateOnSend({ on } as unknown as Parameters<typeof scrubPrivateOnSend>[0]);
    expect(on).toHaveBeenCalledWith("beforeEnvelope", expect.any(Function));
    const envelope = [
      { trace: { transaction: `GET ${PATH}` } },
      [[{ type: "span" }, { items: [{ name: "db", attributes: { "sentry.segment.name": { value: `GET ${PATH}` } } }] }]],
    ];
    (on.mock.calls[0]![1] as (e: unknown) => void)(envelope);
    expect(JSON.stringify(envelope)).not.toContain(KEY);
    expect(JSON.stringify(envelope)).toContain("/share/recruitment/redacted");
  });

  it("takes a case or receipt number out of every address and message, and leaves the envelope's own delivery address", () => {
    const dsn = "https://abc123def456@o45.ingest.us.sentry.io/789";
    const at = "https://permtracker.app";
    const e = scrubPrivate({
      dsn,
      message: "Lookup of G-100-25324-425560 failed at /uscis-case-status?receipt=LIN3512345678 after 3 tries",
      request: { url: `${at}/perm-case-status?case=G-100-25324-425560` },
      breadcrumbs: [{ data: { url: `${at}/signup?road=LIN3512345678_I-140&_rsc=a1` } }, { data: { to: "/login?next=%2Fdashboard%3Froad%3DLIN3512345678" } }],
    });
    expect(JSON.stringify(e)).not.toMatch(/LIN35|425560/);
    expect(e.dsn).toBe(dsn);
    expect(e.message).toBe("Lookup of [redacted] failed at /uscis-case-status?receipt=redacted after 3 tries");
    expect(e.breadcrumbs[0]!.data.url).toBe(`${at}/signup?road=redacted&_rsc=a1`);
  });

  it("takes them out of a query reported on its own, wherever they stand in it", () => {
    const e = scrubPrivate({
      request: { query_string: "t=abc123&page=2" },
      spans: [{ data: { "url.query": "receipt=LIN-35-123-45678", "http.query": "?tab=list&t=abc123" } }],
      message: "at=7 stays",
    });
    expect(e.request.query_string).toBe("t=redacted&page=2");
    expect(e.spans[0]!.data).toEqual({ "url.query": "receipt=redacted", "http.query": "?tab=list&t=redacted" });
    expect(e.message).toBe("at=7 stays");
  });

  it("does nothing without a client", () => {
    expect(() => scrubPrivateOnSend(undefined)).not.toThrow();
  });

  it("is part of what every browser event goes through", async () => {
    const e = await redactBrowserEvent({ request: { url: `https://permtracker.app${PATH}` }, breadcrumbs: [{ data: { to: PATH } }] });
    expect(JSON.stringify(e)).not.toContain(KEY);
  });
});

describe("scrubLog", () => {
  it("takes every address out of a log line and its attributes, and leaves the rest", () => {
    const log = { level: "warn" as const, message: "Couldn't send to Ana.Lee+x@mail.example.com.", attributes: { "sentry.message.parameter.0": "a@b.co", n: 3, at: "2 @ 5" } };
    expect(scrubLog(log)).toEqual({
      level: "warn",
      message: "Couldn't send to email#hidden.",
      attributes: { "sentry.message.parameter.0": "email#hidden", n: 3, at: "2 @ 5" },
    });
  });
});

/** What a date calculator was sent is somebody's dates: the address keeps its path and loses the rest. */
describe("a /v1/dates query string", () => {
  it("is blanked in every address and in the fields Sentry writes it into on its own", () => {
    const sent = "filingOn=2027-03-10&trips=2025-06-01:2025-06-20";
    const e = scrubPrivate({
      request: { url: `https://permtracker.app/v1/dates/citizenship_trips?${sent}`, query_string: sent },
      extra: { path: `/V1//Dates%2Fcitizenship_trips?${sent}` },
      spans: [{ data: { "url.query": `?${sent}`, "http.query": { type: "string", value: sent } } }],
    });
    expect(JSON.stringify(e)).not.toContain("2025");
    expect(e.request.url).toBe("https://permtracker.app/v1/dates/citizenship_trips?redacted");
    expect(scrubLog({ message: `read failed /v1/dates/pwd_validity?determined=2026-03-10` }).message).toBe("read failed /v1/dates/pwd_validity?redacted");
  });

  it("leaves another address's query as it is", () => {
    const e = scrubPrivate({ request: { url: "https://permtracker.app/v1/queue?month=2026-02", query_string: "month=2026-02" } });
    expect(e.request.query_string).toBe("month=2026-02");
  });
});
