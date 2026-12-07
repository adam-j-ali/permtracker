// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { stashClientLinkKey, takeClientLinkKey } from "@/lib/clientLinkKeyCarry";

/**
 * An invitation key rides after the `#` (no browser sends it to a server). A visitor sent to sign in first lands on
 * the sign-in page with it still there; the page moves it to the tab's session storage and out of the address, so no
 * link built from the address carries it, and the accept page takes it back after sign-in.
 */
const KEY = `pcl_${"Ab3".repeat(13)}z`;

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("carrying an invitation key across sign-in", () => {
  it("moves a key from the address into the tab and out of the address", () => {
    window.history.replaceState(null, "", `/login?next=%2Fcases%2Fshared%2Faccept#${KEY}`);
    expect(stashClientLinkKey()).toBe(true);
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?next=%2Fcases%2Fshared%2Faccept");
    expect(takeClientLinkKey()).toBe(KEY);
  });

  it("gives the key back once, then forgets it", () => {
    window.history.replaceState(null, "", `/login#${KEY}`);
    stashClientLinkKey();
    expect(takeClientLinkKey()).toBe(KEY);
    expect(takeClientLinkKey()).toBeNull();
  });

  it("leaves an ordinary section where it is", () => {
    window.history.replaceState(null, "", "/login#terms");
    expect(stashClientLinkKey()).toBe(false);
    expect(window.location.hash).toBe("#terms");
    expect(takeClientLinkKey()).toBeNull();
  });
});
