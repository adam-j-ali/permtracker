import { describe, expect, it } from "vitest";

import { timelineFrom } from "@/lib/uscis/accountReader";
import { PASTE_PROBLEM_LINE, type PasteProblem } from "@/lib/uscis/pastedAnswers";
import { PASTE_SILENT_SAVE, readPaste } from "@/lib/uscis/pastedInput";

// Every value is invented; the field names are the ones people's own answers hold. Receipts are from the reserved
// IOE00000000xx family.
const R = "IOE0000000000";
const R2 = "IOE0000000001";
const TODAY = "2026-12-21";
const CASE = {
  data: {
    receiptNumber: R,
    formType: "I-485",
    applicantName: "JANE EXAMPLE",
    submissionDate: "2025-01-15",
    updatedAtTimestamp: "2026-12-03T15:00:00.000Z",
    elisBeneficiaryAddendum: { firstName: "Jane", dateOfBirth: "1990-01-01", aNumber: "A123456789" },
    events: [
      { eventCode: "IAF", eventDateTime: "2025-01-15", createdAtTimestamp: "2025-01-15T15:00:00.000Z" },
      { eventCode: "FTA0", eventDateTime: "2026-06-19", createdAtTimestamp: "2026-06-19T21:07:50.529Z" },
    ],
    notices: [
      { actionType: "Appointment Scheduled", generationDate: "2025-08-26T04:00:00.000Z", appointmentDateTime: "2025-10-30T13:45:00.000Z", letterId: "400000000" },
    ],
    evidenceRequests: [{ noticeId: "398000000", expirationDate: "2026-10-03T04:00:00.000Z", isExpired: false, isRespondedTo: false }],
  },
  error: null,
};
const TIMES = {
  data: {
    display_text: "Interview scheduled", milestone: 24, milestone_days_remaining: 6,
    ordered_display_text: ["Attend biometrics appointment (if necessary)", "Interview scheduled", "Case decision", "Attend oath ceremony (if approved)"],
    overall: 93, overall_days_remaining: 75, start_date: "2025-01-21", time_until_case_decision: "3 Months",
    time_until_next_milestone: "1 Week", outside_normal_processing_time: false, gpt_call_failed: false,
  },
  error: null,
};
const OFFICE = { data: { receipt_details: { receipt_number: R, form: "I-485", location: "NBC", applicant_name: "EXAMPLE, JANE", receipt_date: "Wed, 15 Jan 2025 00:00:00 GMT" } } };
const DOCS = { data: [{ fileName: "Appointment Scheduled.pdf", contentId: "aB3", type: "Appointment Scheduled", createDate: "2026-06-04T12:09:53.542+0000", sourceType: "USCIS Generated" }] };
const j = (v: unknown) => JSON.stringify(v);
const paste = (text: string) => readPaste([{ name: null, text }], TODAY);
const problem = (text: string) => paste(text).problems[0]?.problem;

describe("everything one case answer says", () => {
  it("its updates, when USCIS last touched it, the letter with its appointment, and the open request", () => {
    const [c] = paste(j(CASE)).found;
    expect(c).toMatchObject({
      receipt: "IOE••••••0000",
      form: "I-485",
      touched: { on: "2026-12-03", silent: true },
      letters: [{ on: "2025-08-26", title: "Appointment Scheduled", appointmentOn: "2025-10-30" }],
      requests: [{ dueOn: "2026-10-03", answered: false }],
    });
    expect(c!.read!.updates).toEqual([{ on: "2025-01-15", code: "IAF" }, { on: "2026-06-19", code: "FTA0" }]);
  });

  it("never the person: no name, birthday, A-Number, address, letter id, or whole receipt in what's shown", () => {
    const { found, cases } = readPaste([{ name: null, text: `${j(CASE)}\n${j(OFFICE)}\n${j(DOCS)}` }], TODAY);
    expect(JSON.stringify([found, cases])).not.toMatch(/JANE|Jane|EXAMPLE|1990|A123456789|400000000|398000000|aB3|\.pdf|IOE0000000000/);
  });

  it("a save carries only each update's day, form and code, the status, received day and office, each notice's title and day, and whether a request is open", () => {
    const { reads } = readPaste([{ name: null, text: `${j(CASE)}${j(OFFICE)}${j(DOCS)}${j(TIMES)}` }], TODAY);
    // A documents answer names no receipt, so its letters are shown and never saved to a guessed case; the estimate started another day.
    expect(reads).toEqual([
      { receipt: R, form: "I-485", status: null, receivedOn: "2025-01-15", office: "NBC", updates: [{ on: "2025-01-15", code: "IAF" }, { on: "2026-06-19", code: "FTA0" }],
        notices: [{ on: "2025-08-26", title: "Appointment Scheduled" }],
        evidence: { open: false, dueOn: null } },
    ]);
  });
});

describe("the day USCIS last touched a case", () => {
  const read = (on: boolean) => readPaste([{ name: null, text: j(CASE) }], TODAY, on);

  it("is saved and shared, as a day with no time, only once the policy names it", () => {
    expect(PASTE_SILENT_SAVE).toBe(false);
    expect(read(false).reads[0]!.stamp).toBeUndefined();
    expect(timelineFrom(read(false).cases).accountEvents).toHaveLength(2);
    expect(read(true).reads[0]!.stamp).toBe("2026-12-03T12:00:00.000Z");
    expect(timelineFrom(read(true).cases).accountEvents?.at(-1)).toEqual({ on: "2026-12-03", form: "i485", code: null });
  });
});

describe("USCIS's own estimate (the processing-times answer)", () => {
  it("days left, the day that comes to, when it was set, and the steps", () => {
    const [c] = paste(j(TIMES)).found;
    expect(c!.receipt).toBeNull();
    expect(c!.estimate).toEqual({
      receipt: null, form: "N-400", nextStep: "Interview scheduled",
      steps: ["Attend biometrics appointment (if necessary)", "Interview scheduled", "Case decision", "Attend oath ceremony (if approved)"],
      decisionDays: 75, stepDays: 6, decisionWas: 93, setDaysAgo: 18, copiedOn: TODAY, decisionOn: "2027-03-06", startedOn: "2025-01-21", late: false,
    });
  });

  it("takes the form and receipt from the address above it, and joins that receipt's case", () => {
    const r = paste(`https://my.uscis.gov/account/case-service/api/cases/I-485/processing_times/${R}\n${j({ ...TIMES, data: { ...TIMES.data, ordered_display_text: ["Case decision"] } })}\n${j(CASE)}`);
    expect(r.found).toHaveLength(1);
    expect(r.found[0]).toMatchObject({ receipt: "IOE••••••0000", form: "I-485", estimate: { form: "I-485", decisionDays: 75 } });
  });

  it("takes the receipt from the name of the file the phone downloaded", () => {
    const r = readPaste([{ name: `${R2}.json`, text: j(TIMES) }], TODAY);
    expect(r.found[0]).toMatchObject({ receipt: "IOE••••••0001", estimate: { decisionDays: 75 } });
  });

  it("counts from the day it was copied, and gives no day when USCIS gave no count", () => {
    expect(readPaste([{ name: null, text: j(TIMES) }], "2026-12-30").found[0]!.estimate!.decisionOn).toBe("2027-03-15");
    const none = paste(j({ data: { milestone_days_remaining: 0, display_text: "Case decision" } })).found[0]!.estimate!;
    expect(none).toMatchObject({ decisionDays: null, decisionOn: null, setDaysAgo: null, form: null });
  });

  it("a file's estimate counts from the day the file was saved", () => {
    expect(readPaste([{ name: "times.json", text: j(TIMES), on: "2026-12-01" }], TODAY).found[0]!.estimate).toMatchObject({ copiedOn: "2026-12-01", decisionOn: "2027-02-14" });
  });

  it("shows no words but a step's name", () => {
    const e = paste(j({ data: { ...TIMES.data, display_text: "Jane Example 123 Main St", ordered_display_text: ["<b>x</b>", "Call 5551234567", "Case decision"] } })).found[0]!.estimate!;
    expect(e.nextStep).toBeNull();
    expect(e.steps).toEqual(["Case decision"]);
  });
});

describe("one or many, in any mix", () => {
  it("several answers in one paste, whatever's between them, one case a receipt", () => {
    const second = { ...CASE, data: { ...CASE.data, receiptNumber: R2, formType: "I-765" } };
    const r = paste(`here's mine\n${j(CASE)}\n\nand the EAD: ${j(second)} thanks ${j(OFFICE)}`);
    expect(r.found.map((c) => [c.receipt, c.form, c.office])).toEqual([["IOE••••••0000", "I-485", "NBC"], ["IOE••••••0001", "I-765", null]]);
    expect(r.problems).toEqual([]);
  });

  it("several files at once, one of them no use, says which", () => {
    const r = readPaste(
      [{ name: "a.json", text: j(CASE) }, { name: `${R2}.txt`, text: j(DOCS) }, { name: "photo.png", text: "", problem: "not-text" }, { name: "b.json", text: "{}" }],
      TODAY,
    );
    expect(r.found.map((c) => c.receipt)).toEqual(["IOE••••••0000", "IOE••••••0001"]);
    expect(r.found[1]!.letters).toEqual([{ on: "2026-06-04", title: "Appointment Scheduled", appointmentOn: null }]);
    expect(r.problems).toEqual([{ name: "photo.png", problem: "not-text" }, { name: "b.json", problem: "unreadable" }]);
  });

  it("a documents list that names no receipt still shows its letters, on their own", () => {
    expect(paste(j(DOCS)).found).toEqual([
      expect.objectContaining({ receipt: null, read: null, letters: [{ on: "2026-06-04", title: "Appointment Scheduled", appointmentOn: null }] }),
    ]);
  });
});

describe("a copy that isn't clean", () => {
  const same = (text: string) => expect(paste(text).found[0]!.read!.updates.map((u) => u.code)).toEqual(["IAF", "FTA0"]);
  it("curly quotes from a phone's notes", () => same(j(CASE).replace(/"([^"]*)"/g, "“$1”")));
  it("a page saved as HTML", () => same(`<html><head><style>p{color:red}</style></head><body><pre>${j(CASE).replace(/"/g, "&quot;")}</pre></body></html>`));
  it("copied without its first character, or its first two", () => {
    same(j(CASE).slice(1));
    same(j(CASE).slice(2));
  });
  it("spread over lines, with a byte mark and odd spaces", () => same(`\uFEFF${JSON.stringify(CASE, null, 2).replace(/ {2}/g, "\u00A0 ")}`));
  it("cut short: everything before the break, and it says the end is missing", () => {
    const whole = j(CASE);
    const r = paste(whole.slice(0, whole.indexOf('"notices"') + 30));
    expect(r.found[0]!.read!.updates.map((u) => u.code)).toEqual(["IAF", "FTA0"]);
    expect(r.problems).toEqual([{ name: null, problem: "cut" }]);
  });
  it("a page of code with no answer in it ends quickly", () => {
    const at = performance.now();
    expect(problem("function a(){ if (x) { y([1, 'a']) } }\n".repeat(20_000))).toBe("unreadable");
    expect(performance.now() - at).toBeLessThan(3_000);
  });
});

describe("what went wrong, and what to do", () => {
  it.each<[string, PasteProblem]>([
    ["", "empty"],
    ['{"message":"Unauthorized"}', "signed-out"],
    ['{"status":401,"error":"x"}', "signed-out"],
    ["<html><title>Sign In | USCIS</title>Sign in to your USCIS account</html>", "signed-out"],
    ["<html><title>USCIS Online Account | Sign In</title><body>Sign In</body></html>", "signed-out"],
    ["Email Address\nPassword\nSign In\nForgot your password?", "signed-out"],
    [`https://my.uscis.gov/account/case-service/api/cases/${R}`, "address"],
    [R, "receipt"],
    [`${R}, ${R2}`, "receipt"],
    ['{"data":null,"error":"x"}', "no-answer"],
    ['{"data":{},"error":null}', "no-answer"],
    ['{"error":"Case not found"}', "no-answer"],
    ['{"data":{"display_text":null,"milestone_days_remaining":null,"overall_days_remaining":null,"gpt_call_failed":true},"error":null}', "no-estimate"],
    ["hello there", "unreadable"],
    ["I-140, Immigrant Petition\nReceipt Number: IOE0000000021\nCase Was Approved", "page"],
    ['{"foo":{"bar":1}}', "unreadable"],
    [`${"x".repeat(1_000_001)}`, "too-big"],
  ])("%.60s is %s", (text, want) => expect(problem(text)).toBe(want));

  it("says nothing about what it could read", () => expect(paste(j(CASE)).problems).toEqual([]));

  it("each has its line: what happened, then what to do", () => {
    for (const line of Object.values(PASTE_PROBLEM_LINE)) {
      expect(line).toMatch(/\. .+\.$/);
      expect(line).not.toMatch(/—|!|error|invalid|JSON/i);
    }
  });
});
