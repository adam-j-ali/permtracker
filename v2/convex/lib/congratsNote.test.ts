import { describe, expect, it } from "vitest";
import {
  NOTES_FROM_MS,
  composeNote,
  composeNotes,
  dueOn,
  isReceiptApproval,
  earnsNote,
  lateAfter,
  noteProgram,
  recordedApprovals,
} from "./congratsNote";

/** 2:15 PM EDT, Monday Oct 19 2026. */
const MON = Date.parse("2026-10-19T18:15:00Z");
const NOW = Date.parse("2026-10-22T23:00:00Z");

function decided(over: Partial<Parameters<typeof earnsNote>[0]> = {}) {
  return {
    caseNumber: "G-100-26070-123456",
    lastSeenStatus: "CERTIFIED",
    confirmedAt: MON - 30 * 86400000,
    decidedAt: MON,
    lastAlertSentAt: MON,
    ...over,
  };
}

describe("which decided cases earn a note", () => {
  it("a certified PERM case the person watched and our alert told them about", () => {
    expect(earnsNote(decided(), NOW)).toBe("perm");
  });

  it("not a denial, a withdrawal, or a certification that lapsed", () => {
    expect(earnsNote(decided({ lastSeenStatus: "DENIED" }), NOW)).toBeNull();
    expect(earnsNote(decided({ lastSeenStatus: "WITHDRAWN" }), NOW)).toBeNull();
    expect(earnsNote(decided({ lastSeenStatus: "CERTIFIED - EXPIRED" }), NOW)).toBeNull();
  });

  it("an H-1B LCA, but not an H-1B1 or E-3 one", () => {
    expect(noteProgram("I-200-26070-123456", "CERTIFIED")).toBe("lca");
    expect(noteProgram("I-203-26070-123456", "CERTIFIED")).toBeNull();
    expect(noteProgram("I-201-26070-123456", "CERTIFIED")).toBeNull();
  });

  it("a PERM job's wage request, issued or upheld, but not an H-1B one or a seasonal case", () => {
    expect(noteProgram("P-100-26070-123456", "DETERMINATION ISSUED")).toBe("pwd");
    expect(noteProgram("P-100-26070-123456", "REDETERMINATION AFFIRMED")).toBe("pwd");
    expect(noteProgram("P-200-26070-123456", "DETERMINATION ISSUED")).toBeNull();
    expect(noteProgram("H-300-26070-123456", "FULL CERTIFICATION")).toBeNull();
  });

  it("only when the alert we sent WAS the decision (a row first seen decided got no email)", () => {
    expect(earnsNote(decided({ lastAlertSentAt: MON - 5 * 86400000 }), NOW)).toBeNull();
    expect(earnsNote(decided({ lastAlertSentAt: undefined }), NOW)).toBeNull();
  });

  it("only when they were watching before DOL decided", () => {
    expect(earnsNote(decided({ confirmedAt: MON + 1000 }), NOW)).toBeNull();
    expect(earnsNote(decided({ confirmedAt: undefined }), NOW)).toBeNull();
  });

  it("not before the hand-written rounds ended, not far back, not unsubscribed", () => {
    const before = NOTES_FROM_MS - 1000;
    expect(earnsNote(decided({ decidedAt: before, lastAlertSentAt: before }), NOW)).toBeNull();
    expect(earnsNote(decided(), NOW + 30 * 86400000)).toBeNull();
    expect(earnsNote(decided({ unsubscribedAt: MON + 1000 }), NOW)).toBeNull();
  });
});

describe("when a note is due", () => {
  it("two business days after the alert's Eastern day", () => {
    expect(dueOn(MON)).toBe("2026-10-21");
    // Friday Oct 23 2026, 3 PM EDT: Monday is one business day, Tuesday two.
    expect(dueOn(Date.parse("2026-10-23T19:00:00Z"))).toBe("2026-10-27");
    // 11:30 PM EDT Monday is still Monday in Eastern time (Tuesday in UTC).
    expect(dueOn(Date.parse("2026-10-20T03:30:00Z"))).toBe("2026-10-21");
  });

  it("goes stale five business days after its day", () => {
    expect(lateAfter("2026-10-21")).toBe("2026-10-28");
  });
});

describe("the note's words", () => {
  // The owner approved this note on Mon Nov 30 2026 (3:06 PM EST): about 130 words in place of 199, and a third
  // question about what PERM Tracker doesn't do yet (the old one offered the I-140, the I-485 and priority date
  // alerts, which the site already has). "So congratulations!" keeps its exclamation mark, his rule since Oct 22.
  it("reads exactly as approved for one PERM case", () => {
    const { subject, body } = composeNote("perm", "G-100-26077-713942");
    expect(subject).toBe("Congrats, and a quick question");
    expect(body).toBe(
      [
        "Hi,",
        "",
        "I'm Adam, and I build PERM Tracker. You signed up for alerts on your PERM case, G-100-26077-713942, and DOL has certified it, so congratulations!",
        "",
        "Next comes the I-140, which your employer has 180 days to file. Once it's filed, look up its receipt number at permtracker.app/uscis-case-status, where you can ask for an email when USCIS changes its status. You can also get an email when your visa bulletin cutoff moves, at permtracker.app/visa-bulletin.",
        "",
        "Three quick questions, if you have a minute:",
        "1. How did you find PERM Tracker?",
        "2. Did our email reach you before you heard from your lawyer or employer?",
        "3. Is there anything you wish PERM Tracker did that it doesn't?",
        "",
        "One line is plenty. And if you'd rather I didn't write again, just say so.",
        "",
        "Adam Ali",
        "PERM Tracker",
        "",
      ].join("\n"),
    );
    expect(body.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(135);
  });

  it("each program has its own next step, and every note asks the same third question", () => {
    expect(composeNote("lca", "I-200-26070-123456").body).toContain(
      "your H-1B LCA, I-200-26070-123456, and DOL has certified it",
    );
    const lca = composeNote("lca", "I-200-26070-123456").body;
    expect(lca).toContain("Next comes the H-1B petition.");
    // The receipt beta is live: no promise to write again when it is.
    expect(lca).toContain("look up its receipt number at permtracker.app/uscis-case-status");
    expect(lca).not.toContain("I'll let you know when it's live");
    const pwd = composeNote("pwd", "P-100-26070-123456").body;
    expect(pwd).toContain("your prevailing wage request, P-100-26070-123456, and DOL has issued the determination");
    for (const body of [lca, pwd]) {
      expect(body).toContain("3. Is there anything you wish PERM Tracker did that it doesn't?");
      expect(body).not.toMatch(/What would help you next|or something else\?|Anything else you'd change/);
      expect(body).toContain("so congratulations!");
    }
  });

  it("has no em dash and no doubled space", () => {
    for (const p of ["perm", "lca", "pwd"] as const) {
      const { body } = composeNote(p, "G-100-26070-123456");
      expect(body).not.toMatch(/—/);
      expect(body).not.toMatch(/ {2}/);
    }
  });

  it("never prices the receipt beta", () => {
    for (const p of ["perm", "lca", "pwd"] as const) {
      expect(composeNote(p, "G-100-26070-123456").body).not.toMatch(/\bfree\b|\bpaid\b/i);
    }
  });
});

describe("one note for several cases", () => {
  it("one case reads exactly as the approved note", () => {
    expect(composeNotes([{ program: "perm", caseNumber: "G-100-26070-123456" }])).toEqual(
      composeNote("perm", "G-100-26070-123456"),
    );
  });

  it("two of one kind are named together and certified both", () => {
    const { body } = composeNotes([
      { program: "perm", caseNumber: "G-100-26070-111111" },
      { program: "perm", caseNumber: "G-100-26070-222222" },
    ]);
    expect(body).toContain(
      "You signed up for alerts on your PERM cases, G-100-26070-111111 and G-100-26070-222222, and DOL has " +
        "certified both, so congratulations!",
    );
    expect(body.match(/Next comes the I-140,/g)).toHaveLength(1);
  });

  it("mixed kinds: each named, each next step once, one third question", () => {
    const { body } = composeNotes([
      { program: "lca", caseNumber: "I-200-26070-333333" },
      { program: "perm", caseNumber: "G-100-26070-111111" },
      { program: "perm", caseNumber: "G-100-26070-222222" },
    ]);
    expect(body).toContain(
      "on your PERM cases, G-100-26070-111111 and G-100-26070-222222, and your H-1B LCA, I-200-26070-333333, " +
        "and DOL has certified all of them, so congratulations!",
    );
    expect(body.indexOf("Next comes the I-140,")).toBeLessThan(body.indexOf("Next comes the H-1B petition."));
    expect(body.match(/^3\. /gm)).toHaveLength(1);
    expect(body).toContain("3. Is there anything you wish PERM Tracker did that it doesn't?");
  });

  it("a wage request and a PERM case: decided in your favor, never a verb that fits only one", () => {
    const { body } = composeNotes([
      { program: "perm", caseNumber: "G-100-26070-111111" },
      { program: "pwd", caseNumber: "P-100-26070-222222" },
    ]);
    expect(body).toContain("and your prevailing wage request, P-100-26070-222222, and DOL has decided both in your favor");
    const two = composeNotes([
      { program: "pwd", caseNumber: "P-100-26070-111111" },
      { program: "pwd", caseNumber: "P-100-26070-222222" },
    ]).body;
    expect(two).toContain("and DOL has issued determinations on both, so congratulations!");
    for (const b of [body, two]) {
      expect(b).not.toMatch(/—/);
      expect(b).not.toMatch(/ {2}/);
      expect(b).not.toMatch(/,,/);
    }
  });
});

describe("a USCIS receipt's note", () => {
  const rec = (caseNumber: string, form: string, status: string) => ({ program: "receipt" as const, caseNumber, form, status });

  it("says approved only when USCIS's words say approved", () => {
    expect(isReceiptApproval("Case Was Approved")).toBe(true);
    expect(isReceiptApproval("Case Approved And Card Will Be Produced")).toBe(true);
    expect(isReceiptApproval("Card Was Delivered To Me By The Post Office")).toBe(false);
    expect(isReceiptApproval("Case Was Reinstated")).toBe(false);
    expect(isReceiptApproval(undefined)).toBe(false);
  });

  it("two approvals name both forms in one sentence, and each card's next step once", () => {
    const { body } = composeNotes([rec("IOE0000000001", "I-485", "Case Was Approved"), rec("IOE0000000002", "I-765", "Case Was Approved")]);
    expect(body).toContain(
      "You signed up for alerts on your I-485, IOE0000000001 and your I-765, IOE0000000002, and USCIS has approved both, so congratulations!",
    );
    expect(body).toContain("Your green card comes in the mail.");
    expect(body).toContain("Your work permit comes in the mail.");
  });

  it("an approval beside another good status gives each its own words", () => {
    const { body } = composeNotes([rec("IOE0000000001", "I-485", "Case Was Approved"), rec("IOE0000000003", "I-131", "Card Was Mailed To Me")]);
    expect(body).toContain(
      'You signed up for alerts on your I-485, IOE0000000001, which USCIS has approved and your I-131, IOE0000000003, which USCIS now shows as "Card Was Mailed To Me", so congratulations!',
    );
    expect(body).toContain("Your travel document is on its way in the mail.");
  });

  it("a form with no card or next step gets no middle paragraph, and a missing form reads as a USCIS case", () => {
    const { body } = composeNotes([rec("IOE0000000004", "I-539", "Case Was Approved")]);
    expect(body).toContain("your I-539, IOE0000000004, and USCIS has approved it, so congratulations!");
    expect(body).not.toContain("comes in the mail");
    const blank = composeNotes([{ program: "receipt", caseNumber: "IOE0000000005", status: "Case Was Approved" }]);
    expect(blank.body).toContain("your USCIS case, IOE0000000005, and USCIS has approved it");
  });

  it("an I-140 approval points to the priority date wait", () => {
    const { body } = composeNotes([rec("IOE0000000006", "I-140", "Case Was Approved")]);
    expect(body).toContain("Next comes the wait for your priority date.");
  });
});

describe("an approval the person typed onto their case", () => {
  const told = (caseNumber: string, form: string) => ({ program: "receipt" as const, caseNumber, form, status: "Case Was Approved" });
  const typed = (caseNumber: string, form: string) => ({ ...told(caseNumber, form), recorded: true });

  it("beside a receipt our alert told: each sentence true, the alert's promise kept only for its own card", () => {
    const { body } = composeNotes([told("IOE0000000001", "I-485"), typed("IOE0000000002", "I-765")]);
    expect(body).toContain(
      "You signed up for alerts on your I-485, IOE0000000001, and USCIS has approved it. You also added your I-765 approval to your PERM Tracker account, so congratulations!",
    );
    expect(body).toContain("Your green card comes in the mail. The alert keeps watching the receipt");
    expect(body).toContain("Your work permit comes in the mail.\n\n");
    expect(body).toContain("Three quick questions");
    expect(body).toContain("Did our email reach you before you heard from your lawyer or employer?");
  });

  it("beside a DOL case our alert told: the DOL sentence, then what the person added", () => {
    const { body } = composeNotes([{ program: "perm", caseNumber: "G-100-26070-123456" }, typed("IOE0000000003", "I-140")]);
    expect(body).toContain(
      "You signed up for alerts on your PERM case, G-100-26070-123456, and DOL has certified it. You also added your I-140 approval to your PERM Tracker account, so congratulations!",
    );
    expect(body).toContain("Next comes the wait for your priority date.");
    expect(body).toContain("Three quick questions");
  });

  it("alone, never asks whether our email reached them first", () => {
    const { body } = composeNotes([typed("IOE0000000004", "N-400")]);
    expect(body).toContain("You added your N-400 approval to your PERM Tracker account, so congratulations!");
    expect(body).not.toContain("signed up for alerts");
    expect(body).not.toContain("Did our email reach you");
    expect(body).toContain("Two quick questions, if you have a minute:\n1. How did you find PERM Tracker?\n2. Is there anything you wish");
  });
});

describe("an EB-4 or EB-5 petition's approval", () => {
  const now = Date.parse("2026-12-22T17:00:00Z");
  const formSaved = (ebCategory?: string) =>
    recordedApprovals(null, { ebCategory, i140ReceiptNumber: "IOE0000000006", i140ApprovalDate: "2026-12-21" }, now).map((a) => a.form);
  const line = "Next comes the wait for your priority date.";
  const body = (form: string, recorded: boolean) =>
    composeNotes([{ program: "receipt", caseNumber: "IOE0000000006", form, status: "Case Was Approved", recorded }]).body;

  it("is named by its own form when the person types it in", () => {
    expect([formSaved("EB-5"), formSaved("EB-4"), formSaved("EB-2"), formSaved()]).toEqual([["I-526"], ["I-360"], ["I-140"], ["I-140"]]);
  });

  it("keeps the priority date line, but not for an I-360 whose kind isn't known", () => {
    expect(body("I-526", true)).toContain(line);
    expect(body("I-526E", false)).toContain(line);
    expect(body("I-360", true)).toContain(line);
    expect(body("I-360", false)).not.toContain(line);
  });
});
