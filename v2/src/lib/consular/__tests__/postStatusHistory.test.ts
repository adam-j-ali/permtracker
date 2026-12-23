import { describe, expect, it } from "vitest";

import { IV_POST_STATUS, POST_STATUS_READ_ON } from "../postStatus";
import { lastChangeOf, POST_STATE_CHANGES, replayed, type PostStateChange } from "../postStatusHistory";

const reopened: PostStateChange = { slug: "harare", on: "2027-02-01", from: "closed", to: "open" };

describe("the dated record of consulates' states", () => {
  it("ends at today's list: a post changed in postStatus.ts has its row here", () => {
    expect(replayed()).toEqual(Object.fromEntries(Object.entries(IV_POST_STATUS).map(([slug, s]) => [slug, s.state])));
    for (const c of POST_STATE_CHANGES) expect(c.on <= POST_STATUS_READ_ON).toBe(true);
  });

  it("refuses a row dated on or before the first read, out of order, or from a state the post wasn't in", () => {
    expect(() => replayed([{ ...reopened, on: "2026-08-01" }])).toThrow();
    expect(() => replayed([reopened, { slug: "doha", on: "2027-01-05", from: "limited", to: "closed" }])).toThrow();
    expect(() => replayed([{ ...reopened, from: "limited" }])).toThrow();
    expect(replayed([reopened]).harare).toBeUndefined();
  });

  it("gives a post's newest change, and none where none was seen", () => {
    const shut: PostStateChange = { slug: "harare", on: "2027-05-01", from: "open", to: "closed" };
    expect(lastChangeOf("harare", [reopened, shut])).toBe(shut);
    expect(lastChangeOf("kabul", [reopened])).toBeNull();
    expect(lastChangeOf(null, [reopened])).toBeNull();
  });
});
