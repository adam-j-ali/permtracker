import { afterEach, describe, expect, it, vi } from "vitest";

import { productUpdatesOff } from "../productUpdates";

const answer = (status: number, body?: unknown) =>
  (async () => new Response(body === undefined ? null : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("whether an address turned product updates off", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sends only to an address subscribed or not yet on the list, and never on a failed read", async () => {
    vi.stubEnv("AUTH_RESEND_KEY", "test-key");
    expect(await productUpdatesOff("a@example.com", answer(200, { unsubscribed: false }))).toBe(false);
    expect(await productUpdatesOff("a@example.com", answer(404))).toBe(false);
    expect(await productUpdatesOff("a@example.com", answer(200, { unsubscribed: true }))).toBe(true);
    expect(await productUpdatesOff("a@example.com", answer(500))).toBe(true);
    expect(await productUpdatesOff("a@example.com", (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBe(true);
    vi.stubEnv("AUTH_RESEND_KEY", "");
    expect(await productUpdatesOff("a@example.com", answer(200, { unsubscribed: false }))).toBe(true);
  });
});
