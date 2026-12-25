import { describe, expect, it } from "vitest";

import { validateTimeline } from "@/lib/communityTimeline";
import { accountSteps, easternDay, formIdOf, readAccount, readAccountValue, timelineFrom } from "@/lib/uscis/accountReader";

/**
 * Reading what a person pastes from their own USCIS account, in the browser only. The JSON below is invented in the
 * shape filers describe (a case with a receipt number, a form and a list of events, each a code and a time); no real
 * person's data is in this file.
 */
const ACCOUNT = JSON.stringify({
  data: [
    {
      receiptNumber: "MSC3590012345",
      formType: "I485",
      submissionDate: "2026-03-02T15:00:00.000Z",
      events: [
        { eventId: "a1", eventCode: "IAF", eventDateTime: "2026-03-04T13:00:00.000Z", receiptNumber: "MSC3590012345" },
        { eventId: "a2", eventCode: "FTA0", eventDateTime: "2026-06-02T02:10:00.000Z" },
        { eventId: "a3", eventCode: "FTA0", eventDateTime: "2026-06-02T02:10:00.000Z" },
        { eventId: "a4", eventCode: "xq7", eventDateTime: "2026-08-01T16:00:00.000Z" },
      ],
    },
    {
      receiptNumber: "IOE0000000000",
      formType: "I-765",
      events: [{ eventCode: "LDA", eventDateTime: "2026-05-20T18:00:00.000Z" }],
    },
  ],
});

describe("reading a pasted account", () => {
  it("finds each case, its form and its updates, by their shape, on the Eastern day", () => {
    const r = readAccount(ACCOUNT);
    expect(r.kind).toBe("json");
    expect(r.cases).toHaveLength(2);
    const i485 = r.cases[0]!;
    expect(i485).toMatchObject({ formLabel: "I-485", form: "i485", center: "NBC", receivedOn: "2026-03-02" });
    // 2:10 AM UTC on June 2 was the evening of June 1 in Washington; the repeat is dropped; a typed-looking code stays.
    expect(i485.updates).toEqual([
      { on: "2026-03-04", code: "IAF" },
      { on: "2026-06-01", code: "FTA0" },
      { on: "2026-08-01", code: "XQ7" },
    ]);
    expect(r.cases[1]).toMatchObject({ form: "i765", center: null, updates: [{ on: "2026-05-20", code: "LDA" }] });
  });

  it("never returns a receipt number whole", () => {
    const r = readAccount(ACCOUNT);
    expect(JSON.stringify(r)).not.toContain("MSC3590012345");
    expect(JSON.stringify(r)).not.toContain("IOE0000000000");
    expect(r.cases[0]!.receipt).toBe("MSC••••••2345");
  });

  it("reads updates from text, a listed code and a date on one line", () => {
    const r = readAccount("I-485  FTA0  06/01/2026\nI-485 IAF 2026-03-04\nEAD card mailed 2026-05-20\nUSCIS said hello");
    expect(r.kind).toBe("text");
    expect(r.cases).toEqual([{ receipt: null, formLabel: "I-485", form: "i485", center: null, receivedOn: null, updates: [{ on: "2026-03-04", code: "IAF" }, { on: "2026-06-01", code: "FTA0" }] }]);
  });

  it("reads any government code on a line that holds only a form, a day and that code, and never an everyday word", () => {
    const codes = (t: string) => readAccount(t).cases.map((c) => [c.formLabel, c.updates.map((u) => u.code)]);
    expect(codes("I-765  DA   07/20/2026")).toEqual([["I-765", ["DA"]]]);
    expect(codes("N-400 | DA | 2026-07-20 10:15 AM")).toEqual([["N-400", ["DA"]]]);
    expect(codes("I-485 is it in yet 07/20/2026")).toEqual([]);
    expect(codes("I-485 DA approved 07/20/2026")).toEqual([]);
    expect(codes("I-485 da 07/20/2026")).toEqual([]);
  });

  it("says it found nothing rather than guessing", () => {
    expect(readAccount("")).toEqual({ kind: "none", cases: [] });
    expect(readAccount("my case is taking forever")).toEqual({ kind: "none", cases: [] });
    expect(readAccount('{"hello": "world"}')).toEqual({ kind: "none", cases: [] });
    expect(readAccount("{not json at all FTA0 2026-01-02")).toMatchObject({ kind: "text" });
  });

  it("maps a form to the timeline's id only for the forms it records", () => {
    expect(formIdOf("I-485J")).toBe("i485j");
    expect(formIdOf("I130")).toBeNull();
    expect(easternDay("2026-01-01T03:00:00Z")).toBe("2025-12-31");
    expect(easternDay("not a date")).toBeNull();
  });

  it("reads a day the receipt details write as an HTTP date at midnight GMT as that day, never the day before", () => {
    expect(easternDay("Wed, 15 Jan 2025 00:00:00 GMT")).toBe("2025-01-15");
    // A moment in an HTTP date is still a moment: 3 AM GMT was the evening before in Washington.
    expect(easternDay("Wed, 15 Jan 2025 03:00:00 GMT")).toBe("2025-01-14");
  });
});

describe("a case's updates as its road (plan N27 E.5)", () => {
  it("draws the person's own steps from the codes, dated by the account, from the day USCIS received it", () => {
    const steps = accountSteps(readAccount(ACCOUNT).cases[0]!, "2026-08-20");
    expect(steps.map((x) => [x.kind, x.on, x.code, x.afterDays])).toEqual([
      ["received", "2026-03-02", null, 0],
      ["update", "2026-03-04", "IAF", 2],
      ["update", "2026-06-01", "FTA0", 91],
      ["update", "2026-08-01", "XQ7", 152],
      ["touch", "2026-08-20", null, 171],
    ]);
  });

  it("colours each update by the step its code names, and counts from the first one when the data gives no received day", () => {
    const steps = accountSteps({
      receipt: null, formLabel: "I-485", form: "i485", center: null, receivedOn: null,
      updates: [
        { on: "2026-04-10", code: "IMAG" },
        { on: "2026-03-04", code: "IAF" },
        { on: "2026-09-01", code: "IEA" },
      ],
    });
    expect(steps.map((x) => [x.code, x.group, x.afterDays])).toEqual([["IAF", "waiting", 0], ["IMAG", "waiting", 37], ["IEA", "approved", 181]]);
  });
});

describe("what the timeline form takes from a reading", () => {
  it("every update on its form, the I-485's center and filing day, and never a receipt number", () => {
    const filled = timelineFrom(readAccount(ACCOUNT).cases);
    expect(filled).toMatchObject({ route: "adjustment", i485Center: "NBC", i485FiledOn: "2026-03-02" });
    expect(filled.accountEvents).toEqual([
      { on: "2026-03-04", form: "i485", code: "IAF" },
      { on: "2026-05-20", form: "i765", code: "LDA" },
      { on: "2026-06-01", form: "i485", code: "FTA0" },
      { on: "2026-08-01", form: "i485", code: "XQ7" },
    ]);
    expect(JSON.stringify(filled)).not.toMatch(/MSC|IOE|\d{10}/);
    expect(validateTimeline(filled, "2026-11-17").ok).toBe(true);
  });
});

/**
 * A paste that names its person, the way a whole response from a signed-in account can: the applicant's name, the
 * A-Number, the date of birth, the mailing address, an email and a phone, the online account number, family members
 * with codes and birthdays of their own, and a notice addressed to the person. Every value is made up (555-01xx is the
 * range set aside for fiction, an SSN starting 000 is never issued, the receipts are of a fiscal year not yet come).
 * Nothing in it may reach what's saved.
 */
const NAMED = {
  first: "JANE",
  middle: "QUINCY",
  last: "SAMPLEPERSON",
  spouse: "JOHN ROBERTSAMPLE",
  aNumber: "A012345678",
  aNumberDashed: "A-012-345-678",
  dob: "1988-07-14",
  dobUs: "07/14/1988",
  childDob: "2016-02-03",
  street: "123 SAMPLE ST APT 4B",
  city: "SPRINGFIELD",
  zip: "62701",
  email: "jane.sampleperson@example.com",
  phone: "217-555-0142",
  account: "000123456789",
  ssn: "000-12-3456",
  passport: "X00000000",
  receipt: "LIN5590000001",
  spouseReceipt: "LIN5590000002",
};

const NAMED_JSON = JSON.stringify({
  data: {
    receiptNumber: NAMED.receipt,
    submissionDate: "2026-03-02",
    submissionTimestamp: "2026-03-02T15:00:00.000Z",
    formType: "I-485",
    formName: "Application to Register Permanent Residence or Adjust Status",
    applicantName: `${NAMED.first} ${NAMED.middle} ${NAMED.last}`,
    closed: false,
    applicant: {
      firstName: NAMED.first,
      lastName: NAMED.last,
      aNumber: NAMED.aNumber,
      dateOfBirth: NAMED.dob,
      countryOfBirthCode: "IND",
      ssn: NAMED.ssn,
      passportNumber: NAMED.passport,
      email: NAMED.email,
      phoneNumber: NAMED.phone,
      uscisOnlineAccountNumber: NAMED.account,
      mailingAddress: { street: NAMED.street, city: NAMED.city, stateCode: "IL", zipCode: NAMED.zip, countryCode: "US", updatedAt: "2026-01-05T15:00:00.000Z" },
    },
    // A family member's record carries a code of its own and a birthday: neither is an update on this case.
    groupMembers: [
      { code: "SP", fullName: NAMED.spouse, birthDate: "1987-02-03", receiptNumber: NAMED.spouseReceipt, updatedAt: "2026-02-01T15:00:00.000Z" },
      { code: "CH", fullName: "AVA SAMPLEPERSON", dob: NAMED.childDob },
    ],
    notices: [
      {
        generationDate: "2026-03-20T12:00:00.000Z",
        letterType: "Biometrics appointment",
        addressee: `${NAMED.first} ${NAMED.last}`,
        address: `${NAMED.street}, ${NAMED.city}, IL ${NAMED.zip}`,
      },
    ],
    events: [
      { receiptNumber: NAMED.receipt, eventId: "e1", eventCode: "IAF", eventDateTime: "2026-03-04T13:00:00.000Z", createdAt: "2026-03-04T13:00:00.000Z" },
      { receiptNumber: NAMED.receipt, eventId: "e2", eventCode: "FTA0", eventDateTime: "2026-06-01T15:00:00.000Z" },
      { receiptNumber: NAMED.receipt, eventId: "e3", eventCode: "IK1", eventDateTime: "2026-08-10T15:00:00.000Z" },
    ],
    updatedAt: "2026-08-10T15:00:00.000Z",
  },
});

const NAMED_TEXT = [
  `Applicant: ${NAMED.first} ${NAMED.middle} ${NAMED.last}`,
  `A-Number: ${NAMED.aNumberDashed}`,
  `Date of birth: ${NAMED.dobUs} BB`,
  `Child's date of birth ${NAMED.childDob} IAF`,
  `Address: ${NAMED.street}, ${NAMED.city}, IL ${NAMED.zip}`,
  `Email ${NAMED.email}  Phone ${NAMED.phone}`,
  `Receipt ${NAMED.receipt}`,
  "I-485  IAF   03/04/2026",
  "I-485  FTA0  06/01/2026",
].join("\n");

/** Every value above, and the parts of each, as they could appear in a string. */
const IDENTIFYING = [
  NAMED.first, NAMED.middle, NAMED.last, "ROBERTSAMPLE", "AVA",
  NAMED.aNumber, "012345678", "012-345-678",
  NAMED.dob, NAMED.dobUs, "1988", "1987-02-03", NAMED.childDob,
  "SAMPLE ST", NAMED.city, NAMED.zip, NAMED.email, "555-0142", "5550142",
  NAMED.account, NAMED.ssn, "123456", NAMED.passport,
  NAMED.receipt, NAMED.spouseReceipt, "5590000001", "5590000002", "0001", "0002",
];

describe("what's saved names nobody (USCIS's account terms, plan M)", () => {
  for (const [kind, paste] of [["case data", NAMED_JSON], ["copied text", NAMED_TEXT]] as const) {
    it(`keeps only each update's day, form and code from ${kind} that names its person`, () => {
      const saved = timelineFrom(readAccount(paste).cases);
      const wire = JSON.stringify(saved);
      for (const v of IDENTIFYING) expect(wire, `${v} reached what's saved`).not.toContain(v);
      // Only these fields, and each update only its day, form and code.
      expect(Object.keys(saved).every((k) => ["route", "accountEvents", "i485Center", "i485FiledOn"].includes(k))).toBe(true);
      for (const e of saved.accountEvents ?? []) expect(Object.keys(e).every((k) => ["on", "form", "code"].includes(k))).toBe(true);
      // A family member's code and a birthday are never an update.
      const codes = (saved.accountEvents ?? []).map((e) => e.code);
      expect(codes).not.toContain("SP");
      expect(codes).not.toContain("CH");
      expect((saved.accountEvents ?? []).every((e) => e.on >= "2026-01-01")).toBe(true);
      // Copied text carries no filing day, so the person types one; with it, the timeline saves.
      expect(validateTimeline({ i485FiledOn: "2026-03-02", ...saved }, "2026-11-29").ok).toBe(true);
    });
  }

  it("still finds the case's own updates in the named case data", () => {
    expect(timelineFrom(readAccount(NAMED_JSON).cases)).toEqual({
      route: "adjustment",
      accountEvents: [
        { on: "2026-03-04", form: "i485", code: "IAF" },
        { on: "2026-06-01", form: "i485", code: "FTA0" },
        { on: "2026-08-10", form: "i485", code: "IK1" },
      ],
      i485Center: "NSC",
      i485FiledOn: "2026-03-02",
    });
  });

  it("shows nothing that names the person either, beyond the masked receipt", () => {
    const shown = JSON.stringify(readAccount(NAMED_JSON)) + JSON.stringify(readAccount(NAMED_TEXT));
    for (const v of IDENTIFYING.filter((x) => x !== "0001" && x !== "0002")) expect(shown, `${v} was shown`).not.toContain(v);
  });

  it("drops what saving wouldn't take, so a hand-made reading can't carry it either", () => {
    const saved = timelineFrom([
      {
        receipt: "LIN••••••0001",
        formLabel: "I-485",
        form: "i485",
        center: "Jane's house",
        receivedOn: "1988-07-14",
        updates: [
          { on: "1988-07-14", code: "BB" },
          { on: "2026-05-01", code: "jane q" },
          { on: "2026-05-02", code: "IAF" },
          { on: "not a day", code: "FTA0" },
        ],
      },
    ]);
    expect(saved).toEqual({ route: "adjustment", accountEvents: [{ on: "2026-05-02", form: "i485", code: "IAF" }] });
  });

  it("never reads a day before 2005 as an account date, the timeline's own floor", () => {
    expect(easternDay("1988-07-14")).toBeNull();
    expect(easternDay("07/14/1988")).toBeNull();
    expect(easternDay("2005-01-01")).toBe("2005-01-01");
  });
});

// The Chrome extension's reading of the person's own account (plan M(b)) uses this same parser, through
// readAccountValue: a value, not a paste, with the whole receipt kept for their own account and the status in words.
// Made-up data; the receipt is the site's own example.
describe("readAccountValue, for a reader that saves to the person's own account", () => {
  const whole = {
    applicant: { firstName: "Jane", lastName: "Example", aNumber: "A123456789", dateOfBirth: "1990-01-01", email: "jane@example.com" },
    cases: [
      {
        receiptNumber: "IOE0000000000",
        formType: "I-485",
        status: "Case Was Received",
        submissionDate: "2026-03-01",
        events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" }],
      },
    ],
  };

  it("keeps the whole receipt only when asked, and reads the status in words", () => {
    const [c] = readAccountValue(whole, { fullReceipts: true }).cases;
    expect(c).toMatchObject({ receiptNumber: "IOE0000000000", formLabel: "I-485", status: "Case Was Received", receivedOn: "2026-03-01" });
    expect(readAccountValue(whole).cases[0]!.receiptNumber).toBeUndefined();
    expect(JSON.stringify(readAccountValue(whole, { fullReceipts: true }))).not.toMatch(/Jane|Example|A123456789|1990-01-01|jane@/);
  });

  it("never takes a status that names a person's details or carries a long number", () => {
    for (const status of ["Mailed to jane@example.com today", "Card sent to 1 Example Way address", "Notice for A123456789 now", "FTA0"]) {
      const [c] = readAccountValue({ cases: [{ ...whole.cases[0], status }] }, { fullReceipts: true }).cases;
      expect(c!.status, status).toBeNull();
    }
  });

  it("reads an N-400's form, and never a day that isn't on the calendar", () => {
    const [c] = readAccountValue({ cases: [{ ...whole.cases[0], formType: "N-400", submissionDate: "2026-02-31", events: [{ eventCode: "IAF", eventDateTime: "2026-02-30" }] }] }, { fullReceipts: true }).cases;
    expect(c).toMatchObject({ formLabel: "N-400", receivedOn: null, updates: [] });
    expect([easternDay("2026-02-31"), easternDay("02/31/2026"), easternDay("2026-02-28")]).toEqual([null, null, "2026-02-28"]);
  });

  it("never throws, whatever the value", () => {
    expect(readAccountValue(null)).toEqual({ kind: "none", cases: [] });
    expect(readAccountValue("text")).toEqual({ kind: "none", cases: [] });
  });
});
