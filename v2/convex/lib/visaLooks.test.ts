/** How the looks at State's visa status page are kept, taken back and followed by a reminder (visaLooks.ts). */
import { describe, expect, it } from "vitest";

import { lookAgainDue, lookRefusal, MAX_LOOKS, unseenFor, withLook, withoutExtensionLooks, type VisaLook, type VisaLooks } from "./visaLooks";
import type { VisaStatusKey } from "./visaStatus";

const look = (status: VisaStatusKey, checkedOn: string, extra: Partial<VisaLook> = {}): VisaLook => ({ status, checkedOn, source: "typed", ...extra });
const all = (...looks: VisaLook[]): VisaLooks => looks.reduce<VisaLooks | null>((row, l) => withLook(row, l), null)!;

describe("a look joins the ones before it", () => {
  it("keeps one line a change, and only moves the day looked when nothing changed", () => {
    const row = all(look("ready", "2026-12-01"), look("ready", "2026-12-08"), look("refused", "2026-12-10"), look("refused", "2026-12-17"));
    expect(row.history.map((l) => [l.status, l.checkedOn])).toEqual([["ready", "2026-12-01"], ["refused", "2026-12-10"]]);
    expect(row).toMatchObject({ status: "refused", checkedOn: "2026-12-17", changedOn: "2026-12-10" });
  });
  it("keeps State's new day as a line, without calling it a new status", () => {
    const row = all(look("refused", "2026-12-01", { statedOn: "2026-11-30" }), look("refused", "2026-12-10", { statedOn: "2026-12-09" }));
    expect(row.history).toHaveLength(2);
    expect(row).toMatchObject({ statedOn: "2026-12-09", changedOn: "2026-12-01" });
  });
  it("reads a look with no State day as the same answer", () => {
    const row = all(look("refused", "2026-12-01", { statedOn: "2026-11-30" }), look("refused", "2026-12-10"));
    expect(row.history).toHaveLength(1);
    expect(row.statedOn).toBe("2026-11-30");
  });
  it("lets a status picked again the same day replace the slip, but never what the extension read", () => {
    expect(all(look("issued", "2026-12-01"), look("refused", "2026-12-01")).history.map((l) => l.status)).toEqual(["refused"]);
    expect(all(look("issued", "2026-12-01", { source: "extension" }), look("refused", "2026-12-01")).history).toHaveLength(2);
  });
  it("puts an earlier look in its place without changing what the case says now", () => {
    const row = all(look("issued", "2026-12-20"), look("ready", "2026-12-01"));
    expect(row.history.map((l) => l.status)).toEqual(["ready", "issued"]);
    expect(row).toMatchObject({ status: "issued", checkedOn: "2026-12-20", changedOn: "2026-12-20" });
  });
  it("keeps the newest lines past the most a case holds", () => {
    let row: VisaLooks | null = null;
    for (let i = 0; i < MAX_LOOKS + 5; i++) row = withLook(row, look(i % 2 ? "ready" : "refused", `2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`));
    expect(row!.history).toHaveLength(MAX_LOOKS);
    expect(row!.status).toBe(MAX_LOOKS % 2 ? "ready" : "refused");
  });
});

describe("taking back what the extension read", () => {
  it("leaves the person's own looks, and nothing when there were none", () => {
    const row = all(look("ready", "2026-12-01"), look("refused", "2026-12-10", { source: "extension" }));
    expect(withoutExtensionLooks(row.history)).toMatchObject({ status: "ready", checkedOn: "2026-12-01", source: "typed" });
    expect(withoutExtensionLooks([look("ready", "2026-12-01", { source: "extension" })])).toBeNull();
  });
});

describe("the days and statuses a look may carry", () => {
  const why = (l: { status?: string; kind?: "iv" | "niv"; source?: "typed" | "extension"; checkedOn?: string; statedOn?: string; createdOn?: string }) =>
    lookRefusal({ status: "ready", kind: "iv", source: "typed", checkedOn: "2026-12-24", ...l }, "2026-12-24", "2026-12-25");
  it("takes today, and State's day one ahead", () => {
    expect(why({ statedOn: "2026-12-25", createdOn: "2026-01-02" })).toBeNull();
  });
  it("refuses a status that isn't State's, a day ahead and a day not on the calendar", () => {
    expect(why({ status: "Approved" })).not.toBeNull();
    // Picked by hand it has to be one that visa can show; what State's page showed is kept as it is.
    expect(why({ kind: "niv" })).not.toBeNull();
    expect(why({ kind: "niv", source: "extension" })).toBeNull();
    expect(why({ checkedOn: "2026-12-25" })).not.toBeNull();
    expect(why({ statedOn: "2026-12-26" })).not.toBeNull();
    expect(why({ statedOn: "2026-02-30" })).not.toBeNull();
    expect(why({ createdOn: "1899-01-01" })).not.toBeNull();
  });
});

describe("the reminder to look again", () => {
  const due = (status: string, today: string) => lookAgainDue({ status, checkedOn: "2026-12-01" }, today);
  it("comes each week after the last look, and not the day of it", () => {
    expect(["2026-12-01", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-15"].map((d) => due("refused", d))).toEqual([false, false, true, false, true]);
  });
  it("ends at six months without a look", () => {
    // 175 days is the last whole week before the 180th.
    expect(["2027-05-25", "2027-06-01"].map((d) => due("refused", d))).toEqual([true, false]);
  });
  it("never comes once the status can't change, or for one we don't know", () => {
    expect(due("issued", "2026-12-08")).toBe(false);
    expect(due("expired", "2026-12-08")).toBe(false);
    expect(due("something", "2026-12-08")).toBe(false);
  });
  it("counts the days nobody has looked from a week on, while the status can change", () => {
    const unseen = (status: string, today: string) => unseenFor({ status, checkedOn: "2026-12-01" }, today);
    expect(["2026-12-07", "2026-12-08", "2027-06-01"].map((d) => unseen("refused", d))).toEqual([null, 7, 182]);
    expect(unseen("issued", "2027-06-01")).toBeNull();
  });
});
