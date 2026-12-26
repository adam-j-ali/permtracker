import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchAction } = vi.hoisted(() => ({ fetchAction: vi.fn() }));
vi.mock("convex/nextjs", () => ({ fetchAction }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

import { POST } from "../route";

const head = (h: object) => btoa(JSON.stringify(h)).replace(/=+$/, "");
const TOKEN = `${head({ alg: "RS256", kid: "k1" })}.e30.c2ln`;
const post = (body: string) => POST(new Request("https://permtracker.app/api/google/security-events", { method: "POST", body }));

describe("the address Google sends its security events to", () => {
  beforeEach(() => void fetchAction.mockReset());

  it.each([["taken", 202], ["refused", 400], ["later", 503], ["off", 404]])("answers %s with %i", async (said, status) => {
    fetchAction.mockResolvedValue(said);
    expect((await post(`${TOKEN}\n`)).status).toBe(status);
    expect(fetchAction.mock.calls[0]![1]).toMatchObject({ token: TOKEN });
  });

  it("has Google send it again when the database can't be reached, and passes on nothing that can't be a token of Google's", async () => {
    fetchAction.mockRejectedValue(new Error("down"));
    expect((await post(TOKEN)).status).toBe(503);
    fetchAction.mockClear();
    for (const junk of [
      "",
      "a".repeat(9000),
      "hello",
      "a.b.c",
      `${TOKEN}.more`,
      TOKEN.slice(0, TOKEN.lastIndexOf(".")),
      `${TOKEN.split(".")[0]}..c2ln`,
      `${head({ alg: "none", kid: "k1" })}.e30.c2ln`,
      `${head({ alg: "HS256", kid: "k1" })}.e30.c2ln`,
      `${head({ alg: "RS256" })}.e30.c2ln`,
      `${head([])}.e30.c2ln`,
      `${TOKEN} ${TOKEN}`,
    ]) expect((await post(junk)).status, junk.slice(0, 40)).toBe(400);
    expect(fetchAction).not.toHaveBeenCalled();
  });
});
