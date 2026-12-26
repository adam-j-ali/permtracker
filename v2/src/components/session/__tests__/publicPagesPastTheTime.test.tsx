/**
 * A computer left signed in past its 30 minutes, then someone else opens a public page: nothing on it says whose
 * account it was. The app itself signs the session out when it opens (SessionKeeper.test.tsx).
 */
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_KEEP_SIGNED_IN = "on";
});
vi.mock("next/navigation", () => ({ usePathname: () => "/perm-case-status" }));

import { PublicSignIn } from "@/components/auth/PublicSignIn";
import { ReviewForm } from "@/components/reviews/ReviewForm";
import { OwnNumberLinks } from "@/components/search/OwnNumberLinks";
import { markGoogleStarted } from "@/lib/auth/googleAttempt";
import { startIdleClock } from "@/lib/auth/idleClock";
import { forgetSignedIn, hasSignedInMark, markSignedIn } from "@/lib/search/ownNumbers";

const OWN = "G-100-23213-123456";
const HOUR = 60 * 60_000;
const ask = vi.fn(async (_address: string) => new Response(JSON.stringify({ cases: [{ number: OWN, label: "PERM" }], receipts: [], lines: [] })));

describe("a public page in a browser left signed in", () => {
  beforeEach(() => {
    forgetSignedIn();
    localStorage.clear();
    sessionStorage.clear();
    ask.mockClear();
    vi.stubGlobal("fetch", ask);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("offers no saved number and fills in no name once the time is up", async () => {
    startIdleClock(Date.now() - HOUR);
    markSignedIn();
    expect(hasSignedInMark()).toBe(false);
    render(<OwnNumberLinks own="cases" />);
    render(<ReviewForm />);
    await new Promise((done) => setTimeout(done, 20));
    expect(ask).not.toHaveBeenCalled();
    expect(screen.queryByText(new RegExp(OWN))).toBeNull();
  });

  it("offers them inside the 30 minutes, and to someone who asked to stay signed in", async () => {
    startIdleClock(Date.now() - HOUR / 3);
    markSignedIn();
    render(<OwnNumberLinks own="cases" />);
    expect(await screen.findByRole("link", { name: new RegExp(OWN) })).toBeTruthy();
    startIdleClock(Date.now() - HOUR);
    localStorage.setItem("pt:keep-signed-in", JSON.stringify({ session: "s1" }));
    expect(hasSignedInMark()).toBe(true);
  });

  it("offers them to someone back from signing in with Google here, hours after the last visit", async () => {
    startIdleClock(Date.now() - HOUR);
    markGoogleStarted();
    render(<PublicSignIn />);
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    expect(hasSignedInMark()).toBe(true);
  });
});
