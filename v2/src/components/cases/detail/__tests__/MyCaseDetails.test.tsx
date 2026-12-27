import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { easternDay } from "@convex/lib/time";

const calls = vi.hoisted(() => ({ update: vi.fn(), watchReceipt: vi.fn(), watchPerm: vi.fn() }));
// What the account's queries answer, by name; nothing until a test says so.
const answers = vi.hoisted(() => new Map<string, unknown>());
// The road's estimate for the answer card is read from the server's figures (useRoadEstimate); none here.
vi.mock("@/components/cases/useRoadWindow", () => ({ useRoadWindow: () => null, useRoadEstimate: () => ({ window: null, figures: null }) }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  // Which switched roads are offered (myRoad.openRoads): not yet answered, so none is.
  useQuery: (ref: Parameters<typeof getFunctionName>[0], args?: unknown) => (args === "skip" ? undefined : answers.get(getFunctionName(ref))),

  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "cases:update") return calls.update;
    if (name === "caseReceipts:watch") return calls.watchReceipt;
    if (name === "caseReceipts:stop") return vi.fn();
    if (name === "caseAlerts:watchMyCase") return calls.watchPerm;
    if (name === "myRoad:setBasis") return async () => ({ ok: true, message: "Saved." });
    // DOL's status noted on the road when its PERM number is saved (src/lib/myCase/fillFromDol.ts).
    if (name === "myRoad:noteDolStatus") return async () => false;
    if (name === "myRoad:setGoal") return async () => ({ ok: true, message: "Saved." });
    throw new Error(`unexpected mutation ${name}`);
  },
}));

import { cleanValue } from "../CaseField";
import { MyCaseDetails } from "../MyCaseDetails";

const ID = "case1" as never;

beforeEach(() => {
  for (const f of Object.values(calls)) f.mockReset();
  answers.clear();
  calls.update.mockResolvedValue(null);
  calls.watchReceipt.mockResolvedValue({ state: "on", message: "" });
  calls.watchPerm.mockResolvedValue({ ok: true, message: "" });
});

describe("cleaning a typed value for its field", () => {
  it("tidies a receipt and a DOL number, and says what each looks like when it's wrong", () => {
    expect(cleanValue({ field: "i485ReceiptNumber", kind: "number" }, " ioe-000-000-0000 ")).toEqual({ ok: true, value: "IOE0000000000" });
    expect(cleanValue({ field: "caseNumber", kind: "number" }, "g10026059671463")).toEqual({ ok: true, value: "G-100-26059-671463" });
    expect(cleanValue({ field: "caseNumber", kind: "number" }, "P-100-26152-966538")).toMatchObject({ ok: false });
    expect(cleanValue({ field: "eadReceiptNumber", kind: "number" }, "hello")).toMatchObject({ ok: false, message: expect.stringMatching(/three letters and ten digits/) });
    expect(cleanValue({ field: "i485FilingDate", kind: "date" }, "  ")).toMatchObject({ ok: false });
  });
});

describe("the offered wage beside DOL's, on a person's own PERM case", () => {
  const WAGES = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdCaseNumber: "P-100-26152-966538", pwdFilingDate: "2025-06-01", pwdDeterminationDate: "2026-01-21" };
  const show = (more: object) => render(<MyCaseDetails caseId={ID} caseData={{ ...WAGES, ...more }} />);

  it("reads a typed yearly wage, and refuses what isn't one", () => {
    const clean = (raw: string) => cleanValue({ field: "pwdWageAmount", kind: "money" }, raw);
    expect(clean("$95,000.50")).toEqual({ ok: true, value: "95000.5" });
    expect(clean("120000")).toEqual({ ok: true, value: "120000" });
    for (const bad of ["0", "-5", "95,00", "95.000", "60/hr", "1e9", "100000000"]) expect(clean(bad), bad).toMatchObject({ ok: false });
  });

  it("shows both with the gap and the rule, under a finished wage request too", () => {
    show({ pwdWageAmount: 120000, offeredWageAmount: 115000 });
    expect(screen.getByText("The offer is $5,000 a year under DOL's wage.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /656\.10\(c\)\(1\)/ })).toHaveAttribute("href", expect.stringContaining("section-656.10"));
  });

  it("says nothing with either one missing, or on a road with no PERM", () => {
    for (const more of [{ pwdWageAmount: 120000 }, { offeredWageAmount: 115000 }, {}, { caseBasis: "family", pwdWageAmount: 120000, offeredWageAmount: 115000 }]) {
      const { unmount } = show(more);
      expect(screen.queryByText(/The offer /)).toBeNull();
      unmount();
    }
  });
});

describe("a person's own case at the National Visa Center", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says on the consulate's step that NVC has reached the DS-260's day", async () => {
    const readings = [{ asOf: "2026-12-21", createdThrough: "2026-12-14", reviewedThrough: "2026-10-08", creationLagDays: 7, reviewLagDays: 74 }];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).startsWith("/api/nvc-times") ? new Response(JSON.stringify({ readings })) : new Response("{}", { status: 404 }))));
    render(<MyCaseDetails caseId={ID} caseData={{ caseBasis: "family", greenCardPath: "consular", caseStatus: "consular", i130ApprovalDate: "2026-05-01", nvcCaseNumber: "ABC2026000001", ds260SubmittedDate: "2026-10-01" }} />);
    await waitFor(() => expect(screen.getByRole("region", { name: "At the National Visa Center" })).toHaveTextContent("NVC has reached documents sent October 1, 2026."));
  });
});

describe("a person's own case, edited as their road", () => {
  const PERM_NOW = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdDeterminationDate: "2026-01-21" };

  it("asks the most useful missing thing in large type, saves it tidied and starts its alert", async () => {
    render(<MyCaseDetails caseId={ID} caseData={PERM_NOW} />);
    const ask = screen.getByLabelText("If your PERM is filed, what's its case number?");
    fireEvent.change(ask, { target: { value: "g10026059671463" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.update).toHaveBeenCalledWith({ id: ID, caseNumber: "G-100-26059-671463" }));
    await waitFor(() => expect(calls.watchPerm).toHaveBeenCalledWith({ caseNumber: "G-100-26059-671463" }));
  });

  it("refuses a wrong number with what it should look like, saving nothing", async () => {
    render(<MyCaseDetails caseId={ID} caseData={PERM_NOW} />);
    fireEvent.change(screen.getByLabelText("If your PERM is filed, what's its case number?"), { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/looks like G-100-26059-671463/)).toBeInTheDocument();
    expect(calls.update).not.toHaveBeenCalled();
  });

  it("takes the older category off with the one removed, so nothing goes on being dated by it", async () => {
    render(<MyCaseDetails caseId={ID} caseData={{ ...PERM_NOW, ebCategory: "EB-2", i140Category: "EB-2" }} />);
    fireEvent.click(document.getElementById("my-case-ebCategory")!);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.update).toHaveBeenCalledWith({ id: ID, ebCategory: null, i140Category: null }));
  });

  it("lights the person's step and opens its saved day on the PERM's own page", () => {
    render(<MyCaseDetails caseId={ID} caseData={{ ...PERM_NOW, caseNumber: "G-100-26059-671463", eta9089FilingDate: "2026-04-14" }} />);
    const perm = screen.getByRole("heading", { name: "PERM" }).closest("li")!;
    expect(perm).toHaveAttribute("aria-current", "step");
    expect(within(perm).getByText("Apr 14, 2026")).toBeInTheDocument();
    expect(within(perm).getByText("You're here")).toBeInTheDocument();
    fireEvent.click(within(perm).getByRole("button", { name: /^Change Apr 14, 2026 Filed/ }));
    expect(window.location.search).toBe("?guide=recruitment&at=perm");
    window.history.replaceState(null, "", "/");
  });

  it("opens any other saved date in place to change or remove it", async () => {
    render(<MyCaseDetails caseId={ID} caseData={{ ...PERM_NOW, eta9089CertificationDate: "2026-05-01", i140FilingDate: "2026-06-02" }} />);
    const petition = screen.getByRole("heading", { name: "I-140" }).closest("li")!;
    fireEvent.click(within(petition).getByRole("button", { name: /^Change Jun 2, 2026 Filed/ }));
    fireEvent.click(within(petition).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.update).toHaveBeenCalledWith({ id: ID, i140FilingDate: null }));
  });

  it("promises an email about DOL's step only while the account sends them", () => {
    const show = (statusEmails: boolean, more: object = {}) => {
      answers.set("emailPrefs:mine", { caseAlerts: [] });
      answers.set("users:currentUserProfile", { emailNotificationsEnabled: true, emailStatusUpdates: statusEmails });
      return render(<MyCaseDetails caseId={ID} caseData={{ ...PERM_NOW, caseNumber: "G-100-26059-671463", eta9089FilingDate: "2026-04-14", ...more }} />);
    };
    const on = show(true);
    expect(screen.getByText("We'll email you when your PERM moves.")).toBeInTheDocument();
    expect(screen.queryByText(/all caught up|Everything you can know/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
    on.unmount();
    for (const off of [() => show(false), () => show(true, { watchEnabled: false })]) {
      const { unmount } = off();
      expect(screen.queryByText(/We'll email you/)).toBeNull();
      expect(screen.getByText("Emails about this case are off.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Your alert settings" })).toHaveAttribute("href", "/settings?tab=notifications");
      unmount();
    }
  });

  it("promises an email about a USCIS step only while its receipt's alert is on, and offers the switch while it's off", async () => {
    const receipt = "IOE0000000021";
    const I485 = { ...PERM_NOW, greenCardPath: "adjustment", caseNumber: "G-100-26059-671463", eta9089FilingDate: "2025-01-02", eta9089CertificationDate: "2025-09-01", i140ReceiptNumber: "IOE0000000022", i140FilingDate: "2025-09-10", i140ApprovalDate: "2025-10-01", i485ReceiptNumber: receipt, i485FilingDate: "2026-03-02" };
    const show = (state: string | null) => {
      answers.set("caseReceipts:forCase", { verified: true, canWatch: true, email: null, followed: [], receipts: state ? [{ caseId: ID, caseLabel: "x", field: "i485ReceiptNumber", form: "I-485", receipt, watch: { state } }] : [] });
      return render(<MyCaseDetails caseId={ID} caseData={I485} />);
    };
    // A form's name is kept whole in its own span, so the words are read across them.
    const page = () => document.body.textContent;
    const on = show("on");
    expect(page()).toContain("We'll email you when your I-485 moves.");
    on.unmount();
    const pending = show("pending");
    expect(screen.getByText("Check your inbox to confirm the email alert.")).toBeInTheDocument();
    pending.unmount();
    const none = show(null);
    expect(page()).not.toMatch(/We'll email you|Get an email/);
    none.unmount();
    show("off");
    expect(page()).not.toContain("We'll email you");
    expect(page()).toContain("Get an email when your I-485 changes.");
    fireEvent.click(screen.getByRole("button", { name: /^Email me changes to the/ }));
    await waitFor(() => expect(calls.watchReceipt).toHaveBeenCalledWith({ caseId: ID, field: "i485ReceiptNumber" }));
  });
});

describe("cleanValue for the new details", () => {
  it("takes an NVC case number in any spacing, and refuses one of the wrong shape", async () => {
    const { cleanValue } = await import("../CaseField");
    expect(cleanValue({ field: "nvcCaseNumber", kind: "text" }, "mba 2026 123456")).toEqual({ ok: true, value: "MBA2026123456" });
    expect(cleanValue({ field: "nvcCaseNumber", kind: "text" }, "12345").ok).toBe(false);
  });
  it("reads an I-589 receipt as a USCIS receipt, never a DOL case number", async () => {
    const { cleanValue } = await import("../CaseField");
    expect(cleanValue({ field: "i589ReceiptNumber", kind: "number" }, "zla 0000000000")).toEqual({ ok: true, value: "ZLA0000000000" });
  });
});

describe("whether a pending USCIS step can be asked about yet, on the step it belongs to", () => {
  const POSTED = { ok: true, published: "2026-12-09", posted: true, rows: [{ office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" }] };
  const I485 = {
    caseBasis: "employment",
    ebCategory: "EB-2",
    countryOfBirth: "IN",
    greenCardPath: "adjustment",
    i140ApprovalDate: "2024-01-10",
    i485FilingDate: "2024-11-01",
    i485FieldOffice: "HAR",
  };
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200, headers: new Headers(), json: async () => POSTED });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("says the I-485 can be asked about now, on the I-485 step, with the tool opened on its form", async () => {
    // Act
    render(<MyCaseDetails caseId={ID} caseData={I485} />);
    // Assert
    const step = screen.getByRole("heading", { name: "I-485" }).closest("li")!;
    const line = await within(step).findByTestId("inquiry-i485");
    expect(line.textContent).toContain(
      "You can ask USCIS about your I-485 now: it's past the time USCIS takes to finish 93% of similar cases (all field offices together, as USCIS posts no separate time for Hartford, Connecticut; posted December 9, 2026).",
    );
    expect(within(line).getByRole("link", { name: "When and how to ask USCIS" })).toHaveAttribute("href", "/tools/uscis-case-inquiry?form=I-485");
    expect(within(screen.getByRole("heading", { name: "I-140" }).closest("li")!).queryByTestId(/^inquiry-/)).toBeNull();
    // A day that has come is never folded away.
    expect(line.closest("details")).toBeNull();
  });

  it("keeps a day still ahead behind its own line", async () => {
    render(<MyCaseDetails caseId={ID} caseData={{ ...I485, i485FilingDate: easternDay() }} />);
    expect((await screen.findByTestId("inquiry-i485")).closest("details")).toHaveTextContent(/^When you can ask USCIS about it/);
  });

  it("shows nothing and asks nothing once the I-485 is approved", () => {
    render(<MyCaseDetails caseId={ID} caseData={{ ...I485, i485ApprovalDate: "2026-10-01" }} />);
    expect(screen.queryByTestId(/^inquiry-/)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says the cutoff couldn't be read when the read fails", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, headers: new Headers(), json: async () => ({ ok: false }) });
    render(<MyCaseDetails caseId={ID} caseData={I485} />);
    expect((await screen.findByTestId("inquiry-i485")).textContent).toContain("USCIS's cutoff for asking about your I-485 couldn't be read just now.");
  });
});

describe("an own road's immigration court", () => {
  const add = () => screen.queryByRole("button", { name: "Add the court and hearings" });

  it("is offered on a TPS or DACA case, shown once kept, and never asked of an OPT or naturalization case", () => {
    for (const [caseBasis, asked] of [["tps", true], ["daca", true], ["opt", false], ["n400", false]] as const) {
      const { unmount } = render(<MyCaseDetails caseId={ID} caseData={{ _id: ID, caseBasis }} />);
      expect(!!add(), caseBasis).toBe(asked);
      unmount();
    }
    const courtHearings = [{ id: "hearing-1-a", date: "2999-06-02", kind: "master" }];
    for (const caseBasis of ["tps", "daca", "opt"]) {
      const { unmount } = render(<MyCaseDetails caseId={ID} caseData={{ _id: ID, caseBasis, courtHearings }} />);
      expect(screen.getAllByRole("region", { name: "Immigration court" }), caseBasis).toHaveLength(1);
      expect(add()).toBeNull();
      unmount();
    }
  });
});

describe("an EB-5 card's conditions", () => {
  const eb5 = { _id: ID, caseBasis: "employment", ebCategory: "EB-5", greenCardPath: "adjustment", i485ApprovalDate: "2998-06-02" };
  const link = () => screen.queryByRole("link", { name: "How long an I-829 takes" });

  it("name the I-829's 90 days under the card, received or not, and only on an EB-5", () => {
    for (const [more, shown] of [[{}, true], [{ cardReceivedDate: "2998-07-01" }, true], [{ ebCategory: "EB-2" }, false]] as const) {
      const { unmount } = render(<MyCaseDetails caseId={ID} caseData={{ ...eb5, ...more }} />);
      expect(!!link(), JSON.stringify(more)).toBe(shown);
      unmount();
    }
  });
});

describe("a blank case of one's own", () => {
  it("shows only what the case is for, never a step, documents or the family card", () => {
    render(<MyCaseDetails caseId={ID} caseData={{ ownCase: true }} after={<p>family card</p>} />);
    expect(screen.getByText("What is this case for?")).toBeInTheDocument();
    for (const gone of [/Your road/, /Your documents/, /Your I-539/, /family card/, /I-140/]) expect(screen.queryByText(gone)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(screen.getByRole("heading", { name: "Your road" })).toBeInTheDocument();
    expect(screen.getByText("family card")).toBeInTheDocument();
  });
});

describe("what was decided later, on the step that carries it", () => {
  const show = (c: object) => render(<MyCaseDetails caseId={ID} caseData={c as Record<string, unknown>} />);
  const on = "2026-12-01";

  it.each([
    ["an I-140", { caseBasis: "employment", ebCategory: "EB-1A", i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01" }, "I-140"],
    ["an I-130", { caseBasis: "family", familyCategory: "F2A", i130FilingDate: "2026-01-05", i130ApprovalDate: "2026-06-01" }, "I-130"],
    ["an O-1's I-129", { caseBasis: "o1", o1FilingDate: "2026-01-05", o1ApprovalDate: "2026-06-01" }, "I-129"],
  ])("%s: a revoked approval stops its step and says what can follow", (_name, c, form) => {
    show({ ...c, petitionRevokedDate: on });
    const note = screen.getByRole("region", { name: `What can come after a revoked ${form}` });
    expect(note.closest("li")!.textContent).toContain("Approval revoked");
    expect(within(note.closest("li")!).queryByText("Done")).toBeNull();
  });

  it.each([
    ["an I-485's", { caseBasis: "employment", ebCategory: "EB-1A", i140ApprovalDate: "2026-06-01", greenCardPath: "adjustment", i485FilingDate: "2026-07-01", eadFilingDate: "2026-07-01", apFilingDate: "2026-07-01", eadDenialDate: on, apDenialDate: on }, ["I-765", "I-131"]],
    ["a K-1's", { caseBasis: "k1", k1ApprovalDate: "2025-06-01", k1EntryDate: "2026-01-05", k1MarriageDate: "2026-02-05", i485FilingDate: "2026-03-01", eadFilingDate: "2026-03-01", apFilingDate: "2026-03-01", eadDenialDate: on, apDenialDate: on }, ["I-765", "I-131"]],
    ["a TPS", { caseBasis: "tps", i821FilingDate: "2026-03-01", eadFilingDate: "2026-03-01", eadDenialDate: on }, ["I-765"]],
    ["a DACA", { caseBasis: "daca", i821dFilingDate: "2026-03-01", eadFilingDate: "2026-03-01", eadDenialDate: on }, ["I-765"]],
    ["an asylum", { caseBasis: "asylum", i589FilingDate: "2025-03-01", eadFilingDate: "2026-03-01", eadDenialDate: on }, ["I-765"]],
  ])("%s denied permits say what can follow", (_name, c, forms) => {
    show(c);
    for (const form of forms) expect(screen.getByRole("region", { name: `What can come after a denied ${form}` })).toBeInTheDocument();
  });

  it("BALCA's decision asks for the certification, without saying which way it went", () => {
    show({ caseBasis: "employment", ebCategory: "EB-2", eta9089FilingDate: "2025-01-06", eta9089DenialDate: "2026-02-02", eta9089BalcaRequestDate: "2026-02-20", eta9089BalcaDecisionDate: on });
    expect(screen.getByRole("heading", { name: "PERM" }).closest("li")!.textContent).toContain("BALCA has decided.");
  });
});
