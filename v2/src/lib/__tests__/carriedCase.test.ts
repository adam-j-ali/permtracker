import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { calculatePWDExpiration } from "@/lib/perm";
import { carriedCaseFields } from "../carriedCaseFields";
import {
  afterAuthPath,
  CARRIED_KEEP_MS,
  carriedHref,
  carriedNumberNoun,
  carriedReceipt,
  carriedSummary,
  cleanCarriedNumber,
  decodeCarried,
  decodeCarriedNumber,
  encodeCarried,
  encodeCarriedNumber,
  forgetCarried,
  forgetCarriedNumber,
  readCarried,
  readCarriedNumber,
  rememberCarried,
  rememberCarriedNumber,
  roadAuthHref,
} from "../carriedCase";

const FULL = { pwd: "2026-01-15", first: "2026-02-01", last: "2026-03-10" };

describe("the dates the deadline calculator carries into the app", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });
  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("round-trips through the address without anything to escape", () => {
    const enc = encodeCarried(FULL);
    expect(enc).toBe("2026-01-15_2026-02-01_2026-03-10");
    expect(encodeURIComponent(enc)).toBe(enc);
    expect(decodeCarried(enc)).toEqual(FULL);
    expect(carriedHref("/signup", FULL)).toBe("/signup?calc=2026-01-15_2026-02-01_2026-03-10");
  });

  it("keeps only what the calculator itself would accept", () => {
    expect(decodeCarried("2026-02-30")).toBeNull(); // no such day
    expect(decodeCarried("not-a-date")).toBeNull();
    expect(decodeCarried("")).toBeNull();
    expect(decodeCarried(null)).toBeNull();
    expect(decodeCarried("2026-01-15_2026-02-01_2026-03-10_2026-04-01")).toBeNull();
    expect(decodeCarried("1850-01-01")).toBeNull();
    // A last step before the first is dropped, never carried as a window.
    expect(decodeCarried("2026-01-15_2026-03-10_2026-02-01")).toEqual({ pwd: "2026-01-15", first: "2026-03-10" });
    // A last step without a first means nothing.
    expect(decodeCarried("2026-01-15__2026-03-10")).toEqual({ pwd: "2026-01-15" });
  });

  it("reads the address before storage, and storage only while it's fresh", () => {
    const now = Date.parse("2026-10-19T12:00:00Z");
    rememberCarried({ pwd: "2026-01-15" }, now);
    expect(readCarried("", now)).toEqual({ pwd: "2026-01-15" });
    expect(readCarried("?calc=2026-02-02", now)).toEqual({ pwd: "2026-02-02" });
    expect(readCarried("", now + CARRIED_KEEP_MS + 1)).toBeNull();
    expect(readCarried("?calc=junk", now)).toEqual({ pwd: "2026-01-15" });
  });

  it("forgets the dates in storage and in the address", () => {
    rememberCarried(FULL);
    window.history.replaceState(null, "", "/dashboard?calc=2026-01-15&tab=1#x");
    forgetCarried();
    expect(window.localStorage.getItem("pt:calculator-case")).toBeNull();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/dashboard?tab=1#x");
    expect(readCarried()).toBeNull();
  });

  it("fills the case from the central wage rule and keeps the recruitment steps as a note", () => {
    const fields = carriedCaseFields(FULL);
    expect(fields.pwdDeterminationDate).toBe("2026-01-15");
    expect(fields.pwdExpirationDate).toBe(calculatePWDExpiration("2026-01-15"));
    expect(fields.recruitmentNotes).toBe(
      "From the deadline calculator: first recruitment step February 1, 2026, last March 10, 2026. Enter each step's own dates under Recruitment and the filing window is worked out from them.",
    );
    // No step entered, no note: an empty note would read as something lost.
    expect("recruitmentNotes" in carriedCaseFields({ pwd: "2026-01-15" })).toBe(false);
  });

  it("sends a new account to the dashboard's setup and a returning one to the new-case form", () => {
    const q = "?calc=2026-01-15_2026-02-01";
    expect(afterAuthPath("signup", q)).toBe("/dashboard?calc=2026-01-15_2026-02-01");
    expect(afterAuthPath("login", q)).toBe("/cases/new?calc=2026-01-15_2026-02-01");
    // Without dates in the address, stored ones never redirect a sign-in.
    rememberCarried({ pwd: "2026-01-15" });
    expect(afterAuthPath("login", "")).toBe("/dashboard");
    expect(afterAuthPath("signup", "?calc=//evil.example")).toBe("/dashboard");
  });

  it("never lets a stored number redirect a sign-in, nor a number in the address beat the dates", () => {
    rememberCarriedNumber({ number: "G-100-26059-671463" });
    expect(afterAuthPath("login", "")).toBe("/dashboard");
    expect(afterAuthPath("signup", "?calc=2026-01-15&road=G-100-26059-671463")).toBe("/dashboard?calc=2026-01-15");
  });

  it("names the dates in one line", () => {
    expect(carriedSummary(FULL)).toBe("wage determination January 15, 2026, recruitment February 1, 2026 to March 10, 2026");
    expect(carriedSummary({ pwd: "2026-01-15", first: "2026-02-01" })).toBe(
      "wage determination January 15, 2026, first recruitment step February 1, 2026",
    );
  });
});

describe("the number a lookup carries to the person's road", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });
  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });

  it("carries only what the road takes: a PERM case, a wage request, a receipt with or without its form", () => {
    expect(cleanCarriedNumber(" g-100-26059-671463 ")).toEqual({ number: "G-100-26059-671463" });
    expect(cleanCarriedNumber("P-100-26125-868956")).toEqual({ number: "P-100-26125-868956" });
    expect(cleanCarriedNumber("ioe 0000000011", "I-485")).toEqual({ number: "IOE0000000011", form: "I-485" });
    // No form read: the number travels, and the road's box asks which form.
    expect(cleanCarriedNumber("IOE0000000011")).toEqual({ number: "IOE0000000011" });
    // An employer's filing is looked up, never added to a person's road.
    expect(cleanCarriedNumber("I-200-25340-123456")).toBeNull();
    expect(cleanCarriedNumber("H-400-25340-123456")).toBeNull();
    expect(cleanCarriedNumber("not a number")).toBeNull();
    expect(cleanCarriedNumber("")).toBeNull();
    expect(cleanCarriedNumber(`G-100-26059-${"1".repeat(60)}`)).toBeNull();
  });

  it("round-trips through the address without anything to escape", () => {
    const receipt = { number: "IOE0000000011", form: "I-140" as const };
    expect(encodeCarriedNumber(receipt)).toBe("IOE0000000011_I-140");
    expect(encodeURIComponent(encodeCarriedNumber(receipt))).toBe(encodeCarriedNumber(receipt));
    expect(decodeCarriedNumber("IOE0000000011_I-140")).toEqual(receipt);
    expect(decodeCarriedNumber("G-100-26059-671463")).toEqual({ number: "G-100-26059-671463" });
    // A form the road doesn't have is dropped, never carried: the number still is.
    expect(decodeCarriedNumber("IOE0000000011_I-129")).toEqual({ number: "IOE0000000011" });
    expect(decodeCarriedNumber("IOE0000000011_I-140_x")).toBeNull();
    expect(decodeCarriedNumber("//evil.example")).toBeNull();
    expect(decodeCarriedNumber(null)).toBeNull();
  });

  it("takes a receipt's form from the lookup only when it's one of the road's", () => {
    expect(carriedReceipt("IOE0000000011", "I-485")).toEqual({ number: "IOE0000000011", form: "I-485" });
    expect(carriedReceipt("IOE0000000011", " i-140 ")).toEqual({ number: "IOE0000000011", form: "I-140" });
    expect(carriedReceipt("IOE0000000011", null)).toEqual({ number: "IOE0000000011" });
    // An H-1B petition isn't a step of any road; a citizenship application is its own road's (naturalization).
    expect(carriedReceipt("IOE0000000011", "I-129")).toBeNull();
    expect(carriedReceipt("IOE0000000011", "N-400")).toEqual({ number: "IOE0000000011", form: "N-400" });
  });

  it("starts sign-up on the waiting side, and sign-in, with the number on the address", () => {
    expect(roadAuthHref("/signup", { number: "G-100-26059-671463" })).toBe("/signup?side=waiting&road=G-100-26059-671463");
    expect(roadAuthHref("/login", { number: "IOE0000000011", form: "I-485" })).toBe("/login?road=IOE0000000011_I-485");
    // A block page carries no number: the person adds their own receipt.
    expect(roadAuthHref("/signup", null)).toBe("/signup?side=waiting");
    expect(roadAuthHref("/login", null)).toBe("/login?next=%2Fdashboard");
  });

  it("reaches the dashboard after sign-up or sign-in, from the address only", () => {
    expect(afterAuthPath("signup", "?side=waiting&road=G-100-26059-671463")).toBe("/dashboard?road=G-100-26059-671463");
    expect(afterAuthPath("login", "?road=IOE0000000011_I-485")).toBe("/dashboard?road=IOE0000000011_I-485");
    expect(afterAuthPath("signup", "?side=waiting&road=I-200-25340-123456")).toBe("/dashboard");
  });

  it("reads the address before storage, and storage only while it's fresh", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    rememberCarriedNumber({ number: "G-100-26059-671463" }, now);
    expect(readCarriedNumber("", now)).toEqual({ number: "G-100-26059-671463" });
    expect(readCarriedNumber("?road=P-100-26125-868956", now)).toEqual({ number: "P-100-26125-868956" });
    expect(readCarriedNumber("?road=junk", now)).toEqual({ number: "G-100-26059-671463" });
    expect(readCarriedNumber("", now + CARRIED_KEEP_MS + 1)).toBeNull();
    // The calculator's dates and a lookup's number are kept apart.
    expect(readCarried("", now)).toBeNull();
  });

  it("forgets the number in storage and in the address, and leaves the dates alone", () => {
    rememberCarried({ pwd: "2026-01-15" });
    rememberCarriedNumber({ number: "IOE0000000011", form: "I-140" });
    window.history.replaceState(null, "", "/dashboard?road=IOE0000000011_I-140&tab=1#x");
    forgetCarriedNumber();
    expect(window.localStorage.getItem("pt:lookup-number")).toBeNull();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/dashboard?tab=1#x");
    expect(readCarriedNumber()).toBeNull();
    expect(readCarried()).toEqual({ pwd: "2026-01-15" });
  });

  it("names the number in a reader's words", () => {
    expect(carriedNumberNoun({ number: "G-100-26059-671463" })).toBe("PERM case");
    expect(carriedNumberNoun({ number: "P-100-26125-868956" })).toBe("wage request");
    expect(carriedNumberNoun({ number: "IOE0000000011", form: "I-485" })).toBe("I-485 receipt");
    expect(carriedNumberNoun({ number: "IOE0000000011" })).toBe("USCIS receipt");
  });
});
