/**
 * The congratulations-note record end to end: who `due` hands back, what it skips and why, and that a note is
 * recorded once. The rules and the words are tested in convex/lib/congratsNote.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { queueRecordedApprovals } from "../congratsNotes";
import { OWN_CASE_ROLE } from "../lib/audience";
import { NOTES_FROM_MS } from "../lib/congratsNote";
import { buildDefaultProfile } from "../lib/userDefaults";

/** 2:15 PM EDT, Monday Oct 19 2026: due Wednesday Oct 21. */
const MON = Date.parse("2026-10-19T18:15:00Z");
/** 9:15 AM EDT, Friday Oct 23 2026. */
const FRI = Date.parse("2026-10-23T13:15:00Z");
const DAY = 86_400_000;

type Row = {
  email?: string;
  caseNumber?: string;
  lastSeenStatus?: string;
  confirmedAt?: number;
  decidedAt?: number;
  lastAlertSentAt?: number;
  unsubscribedAt?: number;
};

async function watch(t: ReturnType<typeof createTestContext>, over: Row = {}) {
  return t.run((ctx) =>
    ctx.db.insert("caseStatusAlerts", {
      email: over.email ?? "watcher@example.com",
      caseNumber: over.caseNumber ?? "G-100-26070-123456",
      createdAt: MON - 40 * DAY,
      confirmedAt: "confirmedAt" in over ? over.confirmedAt : MON - 30 * DAY,
      lastSeenStatus: over.lastSeenStatus ?? "CERTIFIED",
      decidedAt: "decidedAt" in over ? over.decidedAt : MON,
      lastAlertSentAt: "lastAlertSentAt" in over ? over.lastAlertSentAt : MON,
      ...(over.unsubscribedAt !== undefined ? { unsubscribedAt: over.unsubscribedAt } : {}),
    }),
  );
}

describe("congratsNotes.due", () => {
  it("hands back a note on its day, with the case named, and records it once", async () => {
    const t = createTestContext();
    await watch(t);
    const tue = await t.mutation(internal.congratsNotes.due, { now: MON + DAY });
    expect(tue.added).toBe(1);
    expect(tue.notes).toHaveLength(0); // due Wednesday, not yet

    const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(fri.added).toBe(0);
    expect(fri.notes).toHaveLength(1);
    const note = fri.notes[0]!;
    expect(note.email).toBe("watcher@example.com");
    expect(note.dueOn).toBe("2026-10-21");
    expect(note.decidedOn).toBe("2026-10-19");
    expect(note.body).toContain("your PERM case, G-100-26070-123456, and DOL has certified it");
  });

  it("a scheduled note isn't handed back again, and can be scheduled only once", async () => {
    const t = createTestContext();
    await watch(t);
    const [note] = (await t.mutation(internal.congratsNotes.due, { now: FRI })).notes;
    const args = { id: note!.id, zohoMessageId: "z1", scheduledFor: "10/23/2026 10:15:00", now: FRI };
    expect(await t.mutation(internal.congratsNotes.markScheduled, args)).toBe(true);
    expect(await t.mutation(internal.congratsNotes.markScheduled, args)).toBe(false);
    expect((await t.mutation(internal.congratsNotes.due, { now: FRI + 3600_000 })).notes).toHaveLength(0);
    expect(await t.mutation(internal.congratsNotes.markSent, { id: note!.id, now: FRI })).toBe(true);
  });

  it("two certified cases for one address go in one email naming both", async () => {
    const t = createTestContext();
    await watch(t, { caseNumber: "G-100-26070-111111" });
    await watch(t, { caseNumber: "G-100-26070-222222" });
    const r = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(r.added).toBe(2);
    expect(r.notes).toHaveLength(1);
    const note = r.notes[0]!;
    expect(note.ids).toHaveLength(2);
    expect(note.cases.map((c) => c.caseNumber)).toEqual(["G-100-26070-111111", "G-100-26070-222222"]);
    expect(note.body).toContain(
      "your PERM cases, G-100-26070-111111 and G-100-26070-222222, and DOL has certified both",
    );
    // Scheduling the email records both cases, so neither is handed back again.
    for (const id of note.ids) {
      await t.mutation(internal.congratsNotes.markScheduled, {
        id,
        zohoMessageId: "z1",
        scheduledFor: "10/23/2026 10:15:00",
        now: FRI,
      });
    }
    expect((await t.mutation(internal.congratsNotes.due, { now: FRI + 3600_000 })).notes).toHaveLength(0);
  });

  it("a case whose day hasn't come rides along in the email that goes today", async () => {
    const t = createTestContext();
    await watch(t, { caseNumber: "G-100-26070-111111" });
    // Decided Thursday Oct 22: its own day would be Monday Oct 26.
    const thu = Date.parse("2026-10-22T18:15:00Z");
    await watch(t, { caseNumber: "I-200-26290-222222", decidedAt: thu, lastAlertSentAt: thu });
    const r = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]!.cases.map((c) => c.program)).toEqual(["perm", "lca"]);
    expect(r.notes[0]!.body).toContain("Next comes the I-140, which your employer has 180 days to file.");
    expect(r.notes[0]!.body).toContain("Next comes the H-1B petition.");
  });

  it("never a second note: a case certified after the email went is skipped", async () => {
    const t = createTestContext();
    await watch(t, { caseNumber: "G-100-26070-111111" });
    const [note] = (await t.mutation(internal.congratsNotes.due, { now: FRI })).notes;
    await t.mutation(internal.congratsNotes.markScheduled, {
      id: note!.id,
      zohoMessageId: "z1",
      scheduledFor: "10/23/2026 10:15:00",
      now: FRI,
    });
    await t.mutation(internal.congratsNotes.markSent, { id: note!.id, now: FRI });
    const tue = Date.parse("2026-10-27T18:15:00Z");
    await watch(t, { caseNumber: "G-100-26070-222222", decidedAt: tue, lastAlertSentAt: tue });
    const r = await t.mutation(internal.congratsNotes.due, { now: Date.parse("2026-10-30T13:15:00Z") });
    expect(r.notes).toHaveLength(0);
    const rows = await t.run((ctx) => ctx.db.query("congratsNotes").collect());
    expect(rows.find((n) => n.caseNumber === "G-100-26070-222222")?.reason).toBe(
      "already had a note (one per address)",
    );
  });

  it("skips someone written to by hand in an earlier round", async () => {
    const t = createTestContext();
    const early = NOTES_FROM_MS - 5 * DAY;
    await watch(t, { caseNumber: "P-100-26000-111111", lastSeenStatus: "DETERMINATION ISSUED", decidedAt: early, lastAlertSentAt: early, confirmedAt: early - 30 * DAY });
    await watch(t, { caseNumber: "G-100-26070-222222" });
    const r = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(r.notes).toHaveLength(0);
    const [row] = await t.run((ctx) => ctx.db.query("congratsNotes").collect());
    expect(row?.reason).toBe("written to by hand in an earlier round");
  });

  it("no note for a denial, a case first seen decided, or a watcher who signed up after", async () => {
    const t = createTestContext();
    await watch(t, { email: "a@example.com", lastSeenStatus: "DENIED" });
    await watch(t, { email: "b@example.com", lastAlertSentAt: MON - 9 * DAY });
    await watch(t, { email: "c@example.com", confirmedAt: MON + 60_000 });
    const r = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(r.added).toBe(0);
    expect(r.notes).toHaveLength(0);
  });

  it("drops a note whose case moved, whose watcher unsubscribed, or that is too late", async () => {
    const t = createTestContext();
    const moved = await watch(t, { email: "moved@example.com" });
    const gone = await watch(t, { email: "gone@example.com" });
    await watch(t, { email: "late@example.com" });
    await t.mutation(internal.congratsNotes.due, { now: MON + DAY });
    await t.run(async (ctx) => {
      await ctx.db.patch(moved, { lastSeenStatus: "RECONSIDERATION APPEALS", decidedAt: undefined });
      await ctx.db.patch(gone, { unsubscribedAt: MON + 2 * DAY });
    });
    // Thursday Oct 29: past Wednesday Oct 28, five business days after the 21st.
    const r = await t.mutation(internal.congratsNotes.due, { now: Date.parse("2026-10-29T13:15:00Z") });
    expect(r.notes).toHaveLength(0);
    const reasons = (await t.run((ctx) => ctx.db.query("congratsNotes").collect())).map((n) => n.reason).sort();
    expect(reasons).toEqual([
      "more than five business days late",
      "more than five business days late",
      "more than five business days late",
    ]);
  });

  it("a case that moved or an unsubscribe on its day drops the note with its own reason", async () => {
    const t = createTestContext();
    const moved = await watch(t, { email: "moved@example.com" });
    const gone = await watch(t, { email: "gone@example.com" });
    await t.mutation(internal.congratsNotes.due, { now: MON + DAY });
    await t.run(async (ctx) => {
      await ctx.db.patch(moved, { lastSeenStatus: "RECONSIDERATION APPEALS", decidedAt: undefined });
      await ctx.db.patch(gone, { unsubscribedAt: MON + 2 * DAY });
    });
    const r = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(r.notes).toHaveLength(0);
    const reasons = (await t.run((ctx) => ctx.db.query("congratsNotes").collect())).map((n) => n.reason).sort();
    expect(reasons).toEqual(["the case moved again", "unsubscribed from the alert"]);
  });

  it("an opt-out drops what's waiting and blocks every later note", async () => {
    const t = createTestContext();
    await watch(t, { email: "Quiet@Example.com" });
    await t.mutation(internal.congratsNotes.due, { now: MON + DAY });
    const out = await t.mutation(internal.congratsNotes.optOut, { email: "quiet@example.com", now: MON + DAY });
    expect(out).toEqual({ recorded: true, dropped: 1 });
    await watch(t, { email: "Quiet@Example.com", caseNumber: "I-200-26070-333333" });
    const r = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(r.notes).toHaveLength(0);
  });

  it("no note to the site's own test addresses", async () => {
    const t = createTestContext();
    await watch(t, { email: "demo@permtracker.app" });
    expect((await t.mutation(internal.congratsNotes.due, { now: FRI })).notes).toHaveLength(0);
  });
});

describe("congratsNotes.unhold", () => {
  // A note held by the person reading it, then let go (Nov 24 2026: a note held for its law-firm domain was the
  // applicant's own work mail). It goes back to waiting, or, when it was already put in Zoho's Outbox by hand, it's
  // recorded as scheduled so the sent check finds it and no second note goes to that address.
  async function held(t: ReturnType<typeof createTestContext>, email = "first.last@firm.example") {
    await watch(t, { email });
    const [note] = (await t.mutation(internal.congratsNotes.due, { now: FRI })).notes;
    await t.mutation(internal.congratsNotes.skip, { id: note!.id, reason: "a law firm's domain: the owner decides" });
    return note!.id;
  }

  it("puts a held note back to waiting, and due hands it back", async () => {
    const t = createTestContext();
    const id = await held(t);
    expect(await t.mutation(internal.congratsNotes.unhold, { id, now: FRI })).toBe("due");
    const again = await t.mutation(internal.congratsNotes.due, { now: FRI + 3600_000 });
    expect(again.notes.map((n) => n.id)).toEqual([id]);
  });

  it("records a held note already put in the Outbox as scheduled, and then sent", async () => {
    const t = createTestContext();
    const id = await held(t);
    const r = await t.mutation(internal.congratsNotes.unhold, {
      id,
      zohoMessageId: "z9",
      scheduledFor: "10/23/2026 11:26:00",
      now: FRI,
    });
    expect(r).toBe("scheduled");
    expect((await t.mutation(internal.congratsNotes.due, { now: FRI + 3600_000 })).notes).toHaveLength(0);
    expect(await t.mutation(internal.congratsNotes.markSent, { id, now: FRI })).toBe(true);
  });

  it("refuses a note whose person opted out, and one that isn't held", async () => {
    const t = createTestContext();
    const id = await held(t, "quiet@firm.example");
    await t.mutation(internal.congratsNotes.optOut, { email: "quiet@firm.example", now: FRI });
    expect(await t.mutation(internal.congratsNotes.unhold, { id, now: FRI })).toBe("refused: opted out");

    const t2 = createTestContext();
    await watch(t2);
    const [waiting] = (await t2.mutation(internal.congratsNotes.due, { now: FRI })).notes;
    expect(await t2.mutation(internal.congratsNotes.unhold, { id: waiting!.id, now: FRI })).toBe("refused: not held");
  });

  it("refuses when that address already has a note scheduled or sent", async () => {
    const t = createTestContext();
    const id = await held(t, "two@firm.example");
    await watch(t, { email: "two@firm.example", caseNumber: "I-200-26070-444444" });
    const [other] = (await t.mutation(internal.congratsNotes.due, { now: FRI })).notes;
    await t.mutation(internal.congratsNotes.markScheduled, {
      id: other!.id,
      zohoMessageId: "z2",
      scheduledFor: "10/23/2026 10:15:00",
      now: FRI,
    });
    expect(await t.mutation(internal.congratsNotes.unhold, { id, now: FRI })).toBe("refused: already written to");
  });
});

type ReceiptWatch = { email?: string; receipt?: string; confirmedAt?: number; told?: string; toldAt?: number };

/** A confirmed receipt watch whose alert told `told` at `toldAt`, and the receipt's row at that status. */
async function receiptWatch(
  t: ReturnType<typeof createTestContext>,
  over: ReceiptWatch & { group?: string; form?: string; status?: string } = {},
) {
  const receipt = over.receipt ?? "IOE0000000078";
  const told = over.told ?? "Case Was Approved";
  return t.run(async (ctx) => {
    const id = await ctx.db.insert("uscisWatches", {
      email: over.email ?? "receipt@example.com",
      receipt,
      createdAt: MON - 10 * DAY,
      confirmedAt: "confirmedAt" in over ? over.confirmedAt : MON - 9 * DAY,
      lastAlertedStatus: told,
      ...("toldAt" in over ? (over.toldAt === undefined ? {} : { lastAlertedAt: over.toldAt }) : { lastAlertedAt: MON }),
    });
    const have = await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", receipt)).first();
    if (!have) {
      await ctx.db.insert("uscisReceipts", {
        receipt,
        watchers: 1,
        status: over.status ?? told,
        group: over.group ?? "approved",
        form: over.form ?? "I-485",
        checkedAt: MON,
        changedAt: MON,
      });
    }
    return id;
  });
}

describe("congratsNotes.due: USCIS receipts", () => {
  it("congratulates an approval our receipt alert told, two business days on, with the form's next step", async () => {
    const t = createTestContext();
    await receiptWatch(t);
    const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(fri.notes).toHaveLength(1);
    const note = fri.notes[0]!;
    expect(note.program).toBe("receipt");
    expect(note.dueOn).toBe("2026-10-21");
    expect(note.body).toContain("You signed up for alerts on your I-485, IOE0000000078, and USCIS has approved it, so congratulations!");
    expect(note.body).toContain("Your green card comes in the mail.");
    expect(note.body).toContain("Three quick questions");
  });

  it("quotes USCIS's own words for a good status that doesn't say approved", async () => {
    const t = createTestContext();
    await receiptWatch(t, { told: "New Card Is Being Produced" });
    const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(fri.notes[0]!.body).toContain('your I-485, IOE0000000078, and USCIS now shows "New Card Is Being Produced", so congratulations!');
  });

  it("writes nothing for a status our alert didn't tell, one first seen at sign-up, or one that isn't good news", async () => {
    const t = createTestContext();
    await receiptWatch(t, { receipt: "IOE0000000001", toldAt: undefined }); // first seen: told nothing
    await receiptWatch(t, { receipt: "IOE0000000002", confirmedAt: MON + DAY }); // confirmed after the change
    await receiptWatch(t, { receipt: "IOE0000000003", told: "Case Was Denied", group: "denied" });
    await receiptWatch(t, { receipt: "IOE0000000004", email: "late@example.com", toldAt: MON - 60 * DAY });
    const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(fri.added).toBe(0);
    expect(fri.notes).toHaveLength(0);
  });

  it("one note per person: a DOL case and a receipt due together share one email, and nothing after it", async () => {
    const t = createTestContext();
    await watch(t, { email: "both@example.com" });
    await receiptWatch(t, { email: "both@example.com", form: "I-140", told: "Case Was Approved" });
    const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(fri.notes).toHaveLength(1);
    const note = fri.notes[0]!;
    expect(note.ids).toHaveLength(2);
    expect(note.body).toContain("your PERM case, G-100-26070-123456, and DOL has certified it. USCIS has also approved your I-140, IOE0000000078, so congratulations!");
    expect(note.body).not.toContain("your employer has 180 days to file");
    expect(note.body).toContain("Next comes the wait for your priority date.");
    await t.mutation(internal.congratsNotes.markScheduled, { id: note.id, zohoMessageId: "z1", scheduledFor: "10/23/2026 10:00:00", now: FRI });
    for (const id of note.ids.slice(1)) {
      await t.mutation(internal.congratsNotes.markScheduled, { id, zohoMessageId: "z1", scheduledFor: "10/23/2026 10:00:00", now: FRI });
    }
    // A second receipt approved later for the same person: never a second note.
    await receiptWatch(t, { email: "both@example.com", receipt: "IOE0000000009", toldAt: FRI });
    const later = await t.mutation(internal.congratsNotes.due, { now: FRI + 7 * DAY });
    expect(later.notes).toHaveLength(0);
    const rows = await t.run((ctx) => ctx.db.query("congratsNotes").collect());
    expect(rows.find((r) => r.caseNumber === "IOE0000000009")?.reason).toBe("already had a note (one per address)");
  });

  it("drops a waiting note when the receipt turns bad or the watch goes", async () => {
    const t = createTestContext();
    await receiptWatch(t, { receipt: "IOE0000000010", email: "a@example.com" });
    const gone = await receiptWatch(t, { receipt: "IOE0000000011", email: "b@example.com" });
    await t.mutation(internal.congratsNotes.due, { now: MON + DAY });
    await t.run(async (ctx) => {
      const r = await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", "IOE0000000010")).first();
      await ctx.db.patch(r!._id, { status: "Revocation Notice Was Sent", group: "revoked" });
      await ctx.db.delete(gone);
    });
    const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(fri.notes).toHaveLength(0);
    const rows = await t.run((ctx) => ctx.db.query("congratsNotes").collect());
    expect(rows.map((r) => r.reason).sort()).toEqual(["the alert is gone", "the case moved again"]);
  });
});

describe("congratsNotes.due: never a card that went wrong", () => {
  it("writes no note for a card returned to USCIS, destroyed or undeliverable, though USCIS files them as approved", async () => {
    const t = createTestContext();
    await receiptWatch(t, { receipt: "IOE0000000021", email: "r1@example.com", told: "Card Was Returned To USCIS" });
    await receiptWatch(t, { receipt: "IOE0000000022", email: "r2@example.com", told: "Card Was Destroyed" });
    await receiptWatch(t, { receipt: "IOE0000000023", email: "r3@example.com", told: "Card Was Determined As Undeliverable By The Post Office" });
    await receiptWatch(t, { receipt: "IOE0000000024", email: "r4@example.com", told: "Card Is Being Returned to USCIS by Post Office" });
    const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
    expect(fri.notes).toHaveLength(0);
  });
});

describe("congratsNotes.due: a case saved in an account", () => {
  async function saver(t: ReturnType<typeof createTestContext>, email: string, numbers: string[]) {
    return t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { email });
      const ids = [];
      for (const caseNumber of numbers) {
        ids.push(
          await ctx.db.insert("cases", {
            userId,
            employerName: "ACME Robotics",
            positionTitle: "Software Engineer",
            caseNumber,
            caseStatus: "eta9089",
            progressStatus: "filed",
            rfiEntries: [],
            rfeEntries: [],
            notes: [],
            isProfessionalOccupation: false,
            isFavorite: false,
            priorityLevel: "normal",
            tags: [],
            calendarSyncEnabled: true,
            documents: [],
            recruitmentApplicantsCount: 0,
            additionalRecruitmentMethods: [],
            liveStatus: "ANALYST REVIEW",
            liveStatusSeenAt: MON - 30 * DAY,
            liveStatusIsFinal: false,
            createdAt: MON - 40 * DAY,
            updatedAt: MON - 40 * DAY,
          }),
        );
      }
      return ids;
    });
  }

  /** DOL certifies the case while the account watches it: the saved-case watch records the change on Monday. */
  async function certify(t: ReturnType<typeof createTestContext>, caseId: Id<"cases">) {
    await t.mutation(internal.appCaseWatch.recordLiveChange, {
      caseId,
      previousStatus: "ANALYST REVIEW",
      status: "CERTIFIED",
      isFinal: true,
    });
  }

  it("congratulates a saved case DOL certified while its account watched it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(MON);
      const t = createTestContext();
      const [caseId] = await saver(t, "Saver@Example.com", ["G-100-26070-555555"]);
      await certify(t, caseId!);
      const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
      expect(fri.notes).toHaveLength(1);
      expect(fri.notes[0]!.email).toBe("saver@example.com");
      expect(fri.notes[0]!.body).toContain("your PERM case, G-100-26070-555555, and DOL has certified it");
    } finally {
      vi.useRealTimers();
    }
  });

  it("names a case once when its saved copy and a public alert on it both told the decision", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(MON);
      const t = createTestContext();
      const [caseId] = await saver(t, "both-ways@example.com", ["G-100-26070-123456"]);
      await watch(t, { email: "both-ways@example.com", caseNumber: "G-100-26070-123456" });
      await certify(t, caseId!);
      const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
      expect(fri.notes).toHaveLength(1);
      expect(fri.notes[0]!.body.match(/G-100-26070-123456/g)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("congratulates an account holding many cases too, in one note: one per address, whatever it holds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(MON);
      const t = createTestContext();
      const ids = await saver(t, "office@example.com", ["G-100-26070-000001", "G-100-26070-000002", "G-100-26070-000003", "G-100-26070-000004"]);
      await certify(t, ids[0]!);
      await certify(t, ids[1]!);
      const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
      expect(fri.notes).toHaveLength(1);
      expect(fri.notes[0]!.email).toBe("office@example.com");
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops a saved case's waiting note when the case is deleted before its day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(MON);
      const t = createTestContext();
      const [caseId] = await saver(t, "deleter@example.com", ["G-100-26070-777777"]);
      await certify(t, caseId!);
      await t.run(async (ctx) => ctx.db.patch(caseId!, { deletedAt: MON + DAY }));
      const fri = await t.mutation(internal.congratsNotes.due, { now: FRI });
      expect(fri.notes).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("congratsNotes: a USCIS approval typed onto a saved case", () => {
  /** 2:15 PM EST, Monday Dec 14 2026: a note recorded now is due Wednesday Dec 16. */
  const NOW = Date.parse("2026-12-14T19:15:00Z");
  /** 9:00 AM EST, Wednesday Dec 16 2026. */
  const WED = Date.parse("2026-12-16T14:00:00Z");
  const FILED = {
    employerName: "Acme",
    positionTitle: "Engineer",
    pwdFilingDate: "2023-01-10",
    pwdDeterminationDate: "2023-04-10",
    eta9089FilingDate: "2023-08-01",
    eta9089CertificationDate: "2024-05-01",
    i140FilingDate: "2024-06-01",
    i140ApprovalDate: "2024-09-01",
    greenCardPath: "adjustment" as const,
    i485FilingDate: "2026-06-01",
    i485ReceiptNumber: "IOE0000000078",
    eadFilingDate: "2026-06-01",
    eadReceiptNumber: "IOE0000000079",
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  /** An account with one saved case, filed and waiting on USCIS. Its receipts have no alert on. */
  async function saved(
    t: ReturnType<typeof createTestContext>,
    extra: Record<string, unknown> = {},
    jobTitle: string = OWN_CASE_ROLE,
  ) {
    const owner = await createAuthenticatedContext(t, "Owner");
    await t.run(async (ctx) => {
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(owner.userId, { fullName: "Owner" }), jobTitle });
    });
    const caseId = await owner.mutation(api.cases.create, { ...FILED, ...extra });
    const email = (await t.run(async (ctx) => (await ctx.db.get(owner.userId))!.email))!;
    return { owner, caseId, email };
  }
  const notes = (t: ReturnType<typeof createTestContext>) => t.run((ctx) => ctx.db.query("congratsNotes").collect());

  it("queues nothing for a client's case typed in by the attorney managing it, and one for that attorney's own road", async () => {
    const t = createTestContext();
    const { owner, caseId } = await saved(t, {}, "Immigration Attorney");
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: "2026-12-11" });
    expect(await notes(t)).toHaveLength(0);
    await t.run(async (ctx) => ctx.db.patch(caseId, { ownRoad: true }));
    await owner.mutation(api.cases.update, { id: caseId, eadApprovalDate: "2026-12-11" });
    expect((await notes(t)).map((n) => n.form)).toEqual(["I-765"]);
  });

  it("queues one note for an I-485 approval, in words that never say an alert told it", async () => {
    const t = createTestContext();
    const { owner, caseId, email } = await saved(t);
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: "2026-12-11" });
    const rows = await notes(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source: "recorded",
      caseId,
      email,
      caseNumber: "IOE0000000078",
      program: "receipt",
      form: "I-485",
      status: "Case Was Approved",
      state: "due",
      dueOn: "2026-12-16",
    });
    const r = await t.mutation(internal.congratsNotes.due, { now: WED });
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]!.decidedOn).toBe("2026-12-11");
    expect(r.notes[0]!.body).toBe(
      "Hi,\n\n" +
        "I'm Adam, and I build PERM Tracker. You added your I-485 approval to your PERM Tracker account, so congratulations!\n\n" +
        "Your green card comes in the mail.\n\n" +
        "Two quick questions, if you have a minute:\n" +
        "1. How did you find PERM Tracker?\n" +
        "2. Is there anything you wish PERM Tracker did that it doesn't?\n\n" +
        "One line is plenty. And if you'd rather I didn't write again, just say so.\n\n" +
        "Adam Ali\nPERM Tracker\n",
    );
  });

  it("nothing for an approval past the look-back, after today, on the sample case, or without the step's receipt", async () => {
    const t = createTestContext();
    const old = await saved(t);
    await old.owner.mutation(api.cases.update, { id: old.caseId, i485ApprovalDate: "2026-11-20" });
    expect(await notes(t)).toHaveLength(0);

    const sample = await saved(t, { isSample: true });
    await sample.owner.mutation(api.cases.update, { id: sample.caseId, i485ApprovalDate: "2026-12-11" });
    expect(await notes(t)).toHaveLength(0);

    const bare = await saved(t, { eadReceiptNumber: undefined });
    await bare.owner.mutation(api.cases.update, { id: bare.caseId, eadApprovalDate: "2026-12-11" });
    expect(await notes(t)).toHaveLength(0);

    // An approval already on the case before this save isn't news this save recorded.
    const held = await saved(t);
    await t.run((ctx) => ctx.db.patch(held.caseId, { i485ApprovalDate: "2026-12-11" }));
    await held.owner.mutation(api.cases.update, { id: held.caseId, notes: [] });
    expect(await notes(t)).toHaveLength(0);

    // A save refuses a decision dated after today (V-DT-02); the note's own rule holds without that.
    const ahead = await saved(t);
    const queued = await t.run(async (ctx) => {
      const before = (await ctx.db.get(ahead.caseId))!;
      const after: Doc<"cases"> = { ...before, i485ApprovalDate: "2026-12-15" };
      return queueRecordedApprovals(ctx, before, after, NOW);
    });
    expect(queued).toBe(0);
    expect(await notes(t)).toHaveLength(0);
  });

  it("one note per person: the same approval typed again adds nothing, and an approval after the note went is skipped", async () => {
    const t = createTestContext();
    const { owner, caseId } = await saved(t);
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: "2026-12-11" });
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: null });
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: "2026-12-11" });
    expect(await notes(t)).toHaveLength(1);

    const [note] = (await t.mutation(internal.congratsNotes.due, { now: WED })).notes;
    await t.mutation(internal.congratsNotes.markScheduled, { id: note!.id, zohoMessageId: "z1", scheduledFor: "12/16/2026 10:00:00", now: WED });
    await owner.mutation(api.cases.update, { id: caseId, eadApprovalDate: "2026-12-14" });
    const rows = await notes(t);
    expect(rows.find((n) => n.caseNumber === "IOE0000000079")).toMatchObject({ state: "skipped", reason: "already had a note (one per address)" });
    expect((await t.mutation(internal.congratsNotes.due, { now: WED + 2 * DAY })).notes).toHaveLength(0);
  });

  it("two approvals typed before the note goes share one email, which names each with its receipt", async () => {
    const t = createTestContext();
    const { owner, caseId } = await saved(t);
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: "2026-12-11", eadApprovalDate: "2026-12-11" });
    const r = await t.mutation(internal.congratsNotes.due, { now: WED });
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]!.ids).toHaveLength(2);
    expect(r.notes[0]!.body).toContain(
      "You added the approvals of your I-485, IOE0000000078 and your I-765, IOE0000000079, to your PERM Tracker account, so congratulations!",
    );
  });

  it("a receipt our alert told and the person typed in too is named once", async () => {
    const t = createTestContext();
    const { owner, caseId, email } = await saved(t);
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: "2026-12-11" });
    await receiptWatch(t, { email, receipt: "IOE0000000078", confirmedAt: NOW - 30 * DAY, toldAt: NOW });
    const r = await t.mutation(internal.congratsNotes.due, { now: WED });
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]!.body.match(/I-485/g)).toHaveLength(1);
  });

  it("drops the note when the approval is taken off the case before its day", async () => {
    const t = createTestContext();
    const { owner, caseId } = await saved(t);
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: "2026-12-11" });
    await owner.mutation(api.cases.update, { id: caseId, i485ApprovalDate: null });
    expect((await t.mutation(internal.congratsNotes.due, { now: WED })).notes).toHaveLength(0);
    expect((await notes(t))[0]).toMatchObject({ state: "skipped", reason: "the approval was taken off the case" });
  });
});
