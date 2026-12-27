import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";

import { askForAValue } from "@/components/forms/notYetAValue";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { calculatePWDExpiration } from "@/lib/perm";

import { InCaseForm } from "../../../../../test-utils/form-section";
import { PwdDays, PwdNumberField } from "../PwdFields";

const NUMBER = "P-100-26152-966538";
const RECORD = { record: { caseNumber: NUMBER, title: "Software Engineer", filed: "2026-06-01", decided: "2026-11-02", outcome: "DETERMINATION ISSUED", level: "II", wage: 120000 }, fromDol: true };

/** The number's box in a form that keeps what's typed, as the guide and the case form do. */
function Held({ side, start = {}, said }: { side: "own" | "firm"; start?: Partial<CaseFormData>; said?: (values: Partial<CaseFormData>) => void }) {
  const [values, setValues] = useState(start);
  said?.(values);
  return (
    <form aria-label="case">
      <InCaseForm side={side} values={values} onChange={(field, value) => setValues((held) => ({ ...held, [field]: value }))}>
        <PwdNumberField />
      </InCaseForm>
    </form>
  );
}
const type = (value: string) => fireEvent.change(document.getElementById("pwdCaseNumber")!, { target: { value } });
const form = () => screen.getByRole<HTMLFormElement>("form", { name: "case" });

beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => RECORD }))));
afterEach(() => vi.unstubAllGlobals());

describe("a wage request's number on a person's own case", () => {
  it("holds the save while it isn't a whole wage request number, and lets a cleared or whole one through", async () => {
    render(<Held side="own" />);
    type("P-100-26152");
    expect(askForAValue(form())).toBe(true);
    type("G-100-26059-671463");
    expect(askForAValue(form())).toBe(true);
    type("");
    expect(askForAValue(form())).toBe(false);
    type(NUMBER);
    expect(askForAValue(form())).toBe(false);
    await screen.findByText(/^Filled in/);
  });

  it("keeps a number the case already held, however it's written", () => {
    render(<Held side="own" start={{ pwdCaseNumber: "P-400-1" }} />);
    expect(askForAValue(form())).toBe(false);
  });

  it("fills the empty boxes from DOL's record once whole, the wage as a number, and leaves what's typed", async () => {
    let held: Partial<CaseFormData> = {};
    render(<Held side="own" start={{ pwdFilingDate: "2026-05-30" }} said={(values) => (held = values)} />);
    type(` ${NUMBER.toLowerCase()} `);
    await waitFor(() => expect(held.pwdDeterminationDate).toBe("2026-11-02"));
    expect(held).toMatchObject({
      pwdCaseNumber: NUMBER,
      pwdFilingDate: "2026-05-30",
      pwdExpirationDate: calculatePWDExpiration("2026-11-02"),
      pwdWageLevel: "Level II",
      pwdWageAmount: 120000,
    });
  });

  it("asks nothing of a case manager's box, which takes a number as it's typed", () => {
    render(<Held side="firm" />);
    type("P-100-26152");
    expect(askForAValue(form())).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("the last day a wage determination holds, typed by the person", () => {
  const show = (values: Partial<CaseFormData>) => render(<InCaseForm side="own" values={values}><PwdDays /></InCaseForm>);
  const RULE = /By DOL's rule/;
  const determined = "2026-11-02";
  afterEach(() => vi.useRealTimers());

  it("says the rule's day when another is typed, and nothing when it's the rule's", () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T17:00:00Z") });
    const { unmount } = show({ pwdDeterminationDate: determined, pwdExpirationDate: "2027-03-01" });
    expect(screen.getByText(RULE)).toHaveTextContent("Jun 30, 2027");
    unmount();
    show({ pwdDeterminationDate: determined, pwdExpirationDate: calculatePWDExpiration(determined) });
    expect(screen.queryByText(RULE)).toBeNull();
  });

  it("says it has gone by only while the PERM isn't filed", () => {
    vi.useFakeTimers({ now: new Date("2027-07-02T17:00:00Z") });
    const values = { pwdDeterminationDate: determined, pwdExpirationDate: calculatePWDExpiration(determined) };
    const { unmount } = show(values);
    expect(screen.getByText("That day has gone by.")).toBeInTheDocument();
    unmount();
    show({ ...values, eta9089FilingDate: "2027-05-03" });
    expect(screen.queryByText("That day has gone by.")).toBeNull();
  });
});
