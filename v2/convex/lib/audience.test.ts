import { describe, expect, it } from "vitest";

import {
  audienceLine,
  audienceOf,
  countAudiences,
  MANAGING_ROLE,
  OWN_CASE_ROLE,
  ROLE_ASKED_FROM,
  sideOf,
  sideWithPick,
} from "./audience";

describe("audienceOf", () => {
  it("reads the onboarding buttons exactly", () => {
    expect(audienceOf("Immigration Attorney")).toBe("practice");
    expect(audienceOf("Paralegal")).toBe("practice");
    expect(audienceOf("HR Professional")).toBe("practice");
    expect(audienceOf("Employer/Petitioner")).toBe("practice");
    expect(audienceOf(OWN_CASE_ROLE)).toBe("own-case");
    expect(audienceOf("Other")).toBe("other");
  });

  it("reads a role typed in Settings by the work it names", () => {
    expect(audienceOf("Partner, immigration attorney")).toBe("practice");
    expect(audienceOf("HR")).toBe("practice");
    expect(audienceOf("Software engineer")).toBe("other");
    // "law" alone is a word in too many job titles to count.
    expect(audienceOf("Lawn care")).toBe("other");
  });

  it("calls a missing role unstated, never practice", () => {
    expect(audienceOf(undefined)).toBe("unstated");
    expect(audienceOf(null)).toBe("unstated");
    expect(audienceOf("   ")).toBe("unstated");
  });
});

describe("countAudiences and audienceLine", () => {
  it("counts every account once and names only the buckets that have one", () => {
    const counts = countAudiences(["Paralegal", OWN_CASE_ROLE, OWN_CASE_ROLE, undefined]);
    expect(counts).toEqual({ practice: 1, "own-case": 2, other: 0, unstated: 1 });
    expect(audienceLine(counts)).toBe("1 in practice, 2 own case, 1 no role");
  });
});

/**
 * Which side of the app an account opens on. The profile's `userType` can't say: it holds "individual" on every
 * account, firms included (the firm hierarchy it once told apart was removed). The role picked at setup says it, and an
 * account that skipped the question since setup began asking it is the waiting side (Dec 8 2026: the Chrome Web Store
 * reviewer's new account skipped setup and opened on the case manager's dashboard).
 */
describe("sideOf", () => {
  const OCT_20 = Date.parse("2026-10-20T12:00:00-04:00");
  const SEP_20 = Date.parse("2026-09-20T12:00:00-04:00");
  const profile = (jobTitle?: string, at = OCT_20) => ({ jobTitle, createdAt: at, _creationTime: at });

  it("puts the roles that file cases on the managing side, however old the account", () => {
    for (const role of ["Immigration Attorney", "Paralegal", "HR Professional", "Employer/Petitioner", "Partner, immigration attorney"]) {
      expect(sideOf(profile(role))).toBe("managing");
      expect(sideOf(profile(role, SEP_20))).toBe("managing");
    }
  });

  it("puts waiting on my own case and Other on the waiting side", () => {
    expect(sideOf(profile(OWN_CASE_ROLE))).toBe("waiting");
    expect(sideOf(profile("Other"))).toBe("waiting");
    expect(sideOf(profile(OWN_CASE_ROLE, SEP_20))).toBe("waiting");
  });

  it("puts a newer account that skipped the role question on the waiting side", () => {
    expect(sideOf(profile(undefined))).toBe("waiting");
    expect(sideOf(profile("  "))).toBe("waiting");
    expect(sideOf({ jobTitle: undefined, createdAt: ROLE_ASKED_FROM, _creationTime: ROLE_ASKED_FROM })).toBe("waiting");
  });

  it("keeps an older account without a role on the managing side, as its dashboard always was (mostly firms)", () => {
    expect(sideOf(profile(undefined, SEP_20))).toBe("managing");
    expect(sideOf({ jobTitle: undefined, createdAt: ROLE_ASKED_FROM - 1, _creationTime: ROLE_ASKED_FROM - 1 })).toBe("managing");
  });

  it("reads the record's own creation time when the profile has no createdAt", () => {
    expect(sideOf({ jobTitle: undefined, _creationTime: OCT_20 })).toBe("waiting");
    expect(sideOf({ jobTitle: undefined, _creationTime: SEP_20 })).toBe("managing");
  });

  it("is the managing side with no profile at all", () => {
    expect(sideOf(null)).toBe("managing");
  });
});

describe("the side picked at sign-up", () => {
  const fresh = { _creationTime: ROLE_ASKED_FROM + 1 };
  it("saves managing cases as a practice role, on the managing side", () => {
    expect(audienceOf(MANAGING_ROLE)).toBe("practice");
    expect(sideOf({ ...fresh, jobTitle: MANAGING_ROLE })).toBe("managing");
  });

  it("opens a new account on the side it picked until setup saves the role", () => {
    expect(sideWithPick(fresh, "managing")).toBe("managing");
    expect(sideWithPick(fresh, "waiting")).toBe("waiting");
    expect(sideWithPick(fresh, null)).toBe("waiting");
  });

  it("never lets the pick override a saved role, or stand in for a missing profile", () => {
    expect(sideWithPick({ ...fresh, jobTitle: OWN_CASE_ROLE }, "managing")).toBe("waiting");
    expect(sideWithPick({ ...fresh, jobTitle: "Paralegal" }, "waiting")).toBe("managing");
    expect(sideWithPick(null, "waiting")).toBe("managing");
  });
});
