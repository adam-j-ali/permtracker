/**
 * Where a follow form sends itself: through the site, with the session, only for the signed-in account's own address
 * (src/lib/postFollow.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const own = vi.hoisted(() => ({ address: null as string | null }));

vi.mock("@/lib/search/ownNumbers", () => ({ OWN_FOLLOW_PATH: "/api/follow", loadOwnAddress: async () => own.address }));

import { postFollow } from "@/lib/postFollow";

const sent = vi.fn(async () => new Response("{}"));

beforeEach(() => {
  own.address = null;
  sent.mockClear();
  vi.stubGlobal("fetch", sent);
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
});

const where = () => sent.mock.calls.map(([url]) => url);

describe("sending a follow", () => {
  it("carries the session for the account's own address, however it's typed", async () => {
    own.address = "me@example.com";
    await postFollow("/digest/subscribe", { email: " Me@Example.com " });
    expect(where()).toEqual(["/api/follow"]);
  });

  it("posts to the form's route for any other address", async () => {
    own.address = "me@example.com";
    await postFollow("/digest/subscribe", { email: "other@example.com" });
    expect(where()).toEqual(["/c/digest/subscribe"]);
  });

  it("falls back to the form's route when the session is refused", async () => {
    own.address = "me@example.com";
    sent.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    await postFollow("/digest/subscribe", { email: "me@example.com" });
    expect(where()).toEqual(["/api/follow", "/c/digest/subscribe"]);
  });

  it("posts to the form's route when nobody is signed in", async () => {
    await postFollow("/digest/subscribe", { email: "me@example.com" });
    expect(where()).toEqual(["/c/digest/subscribe"]);
  });
});
