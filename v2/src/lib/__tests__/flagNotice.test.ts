import { describe, expect, it } from "vitest";

import { FLAG_NOTICE_MAX_AGE_MS, liveFlagNotice, noticeWindowEnd } from "../flagNotice";

const NOW = Date.parse("2026-10-27T21:10:00Z");
const doc = { active: true, heading: "Scheduled Maintenance", body: "Starting on Tuesday, October 27, 2026 at 7:00 PM Eastern Time, ...", firstSeenAt: NOW - 600_000, checkedAt: NOW - 300_000 };

describe("DOL's FLAG notice", () => {
  it("shows a current notice as DOL wrote it", () => {
    expect(liveFlagNotice(doc, NOW)).toMatchObject({ heading: "Scheduled Maintenance", checkedAt: doc.checkedAt });
  });
  it("shows nothing when no notice is up", () => {
    expect(liveFlagNotice({ ...doc, active: false }, NOW)).toBeNull();
  });
  it("drops a reading too old to trust, so a stopped job can't keep a banner up", () => {
    expect(liveFlagNotice({ ...doc, checkedAt: NOW - FLAG_NOTICE_MAX_AGE_MS - 1 }, NOW)).toBeNull();
  });
  it("shows nothing for an unreadable or empty document", () => {
    expect(liveFlagNotice(null, NOW)).toBeNull();
    expect(liveFlagNotice("x", NOW)).toBeNull();
    expect(liveFlagNotice({ ...doc, heading: "", body: "" }, NOW)).toBeNull();
  });
});

describe("a notice that dates its own window", () => {
  const body = "On Sunday, December 20, 2026, between 12:00 AM and 2:00 AM Eastern Time, Login.gov will conduct system maintenance.";

  it("ends at the window's last time, Eastern", () => {
    expect(new Date(noticeWindowEnd(body)!).toISOString()).toBe("2026-12-20T07:00:00.000Z");
    expect(noticeWindowEnd("FLAG is down for maintenance.")).toBeNull();
  });

  it("shows during the window and not after it, though FLAG still posts it", () => {
    const doc = (at: number) => ({ active: true, heading: "Login.gov Scheduled Maintenance", body, checkedAt: at, firstSeenAt: at });
    const during = Date.parse("2026-12-20T06:00:00Z");
    const after = Date.parse("2026-12-21T05:50:00Z");
    expect(liveFlagNotice(doc(during), during)).not.toBeNull();
    expect(liveFlagNotice(doc(after), after)).toBeNull();
  });
});
