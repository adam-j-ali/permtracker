import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchAction } = vi.hoisted(() => ({ fetchAction: vi.fn() }));
vi.mock("convex/nextjs", () => ({ fetchAction }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

import { POST } from "../route";

const post = (body: string) => POST(new Request("https://permtracker.app/api/google/security-events", { method: "POST", body }));

describe("the address Google sends its security events to", () => {
  beforeEach(() => void fetchAction.mockReset());

  it.each([["taken", 202], ["refused", 400], ["later", 503], ["off", 404]])("answers %s with %i", async (said, status) => {
    fetchAction.mockResolvedValue(said);
    expect((await post("a.b.c\n")).status).toBe(status);
    expect(fetchAction.mock.calls[0]![1]).toMatchObject({ token: "a.b.c" });
  });

  it("has Google send it again when the database can't be reached, and passes on nothing empty or huge", async () => {
    fetchAction.mockRejectedValue(new Error("down"));
    expect((await post("a.b.c")).status).toBe(503);
    fetchAction.mockClear();
    expect((await post("")).status).toBe(400);
    expect((await post("a".repeat(9000))).status).toBe(400);
    expect(fetchAction).not.toHaveBeenCalled();
  });
});
