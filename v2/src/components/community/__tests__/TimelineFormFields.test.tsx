import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ACCOUNT_CODES, I485_CENTERS, type TimelineInput } from "@/lib/communityTimeline";
import type { TimelineRoad } from "@convex/lib/timelineShareRoads";

import { TimelineFormFields } from "../TimelineFormFields";
import { textContent } from "../../../../test-utils/text-content";

/**
 * The timeline form's account updates, service center and hints: what a person filling it sees and can do. The rules
 * behind them are convex/lib/communityTimeline.ts's, held by its own tests.
 */

/** The form as the last change left it. */
let last: TimelineInput = {};
const record = (f: TimelineInput): TimelineInput => {
  last = f;
  return f;
};

/** "case": the PERM case page's road (only the PERM categories, every date up front); "open": no road known. */
const PERM_ROAD: TimelineRoad = { route: null, basis: "employment", perm: true };

function Form({ start = { route: "adjustment" } as TimelineInput, variant = "open" as "open" | "case" }) {
  const [form, setForm] = useState<TimelineInput>(start);
  return (
    <TimelineFormFields
      uid="t"
      road={variant === "case" ? PERM_ROAD : null}
      form={form}
      set={(k, v) => setForm((f) => record({ ...f, [k]: v }))}
    />
  );
}

const updates = () => screen.getByRole("group", { name: "Updates in your USCIS account" });

describe("the account updates", () => {
  it("adds an update with a date, a form and a code from the list, all optional but the date", () => {
    render(<Form />);
    fireEvent.click(within(updates()).getByRole("button", { name: "Add an account update" }));
    const first = screen.getByRole("group", { name: "Account update 1" });
    const code = within(first).getByLabelText("Code") as HTMLSelectElement;
    expect([...code.options].map((o) => o.textContent)).toEqual(["No code, only a new date", ...ACCOUNT_CODES, "Other (type the code)"]);
    fireEvent.change(within(first).getByLabelText("Date it showed"), { target: { value: "2026-05-04" } });
    fireEvent.change(within(first).getByLabelText("Form"), { target: { value: "i485" } });
    fireEvent.change(code, { target: { value: "FTA0" } });
    expect(last.accountEvents).toEqual([{ on: "2026-05-04", form: "i485", code: "FTA0" }]);
  });

  it("opens a box to type a code under Other, upper-cased, and closes it when a listed code is picked", () => {
    render(<Form />);
    fireEvent.click(within(updates()).getByRole("button", { name: "Add an account update" }));
    const first = screen.getByRole("group", { name: "Account update 1" });
    fireEvent.change(within(first).getByLabelText("Code"), { target: { value: "__other" } });
    const typed = within(first).getByLabelText("Type the code");
    expect(typed.getAttribute("aria-describedby")).toBeTruthy();
    fireEvent.change(typed, { target: { value: "xq7z" } });
    expect(last.accountEvents?.[0]?.code).toBe("XQ7Z");
    fireEvent.change(within(first).getByLabelText("Code"), { target: { value: "IAF" } });
    expect(within(first).queryByLabelText("Type the code")).toBeNull();
    expect(last.accountEvents?.[0]?.code).toBe("IAF");
  });

  it("removes the update its button names, keeping the others and their typed codes", () => {
    render(<Form start={{ route: "adjustment", accountEvents: [{ on: "2026-01-02", code: "IAF" }, { on: "2026-02-03", code: "QZ9" }] }} />);
    expect(within(screen.getByRole("group", { name: "Account update 2" })).getByLabelText("Type the code")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove account update 1" }));
    expect(last.accountEvents).toEqual([{ on: "2026-02-03", code: "QZ9" }]);
    expect(within(screen.getByRole("group", { name: "Account update 1" })).getByLabelText("Type the code")).toBeTruthy();
  });

  it("is on the case page's form too", () => {
    render(<Form variant="case" />);
    expect(within(updates()).getByRole("button", { name: "Add an account update" })).toBeTruthy();
  });
});

describe("the service center and the hints", () => {
  it("offers the six centers beside the office, and none on a consular timeline", () => {
    const { unmount } = render(<Form />);
    const center = screen.getByLabelText("Service center that took in the I-485") as HTMLSelectElement;
    expect([...center.options].slice(1).map((o) => o.value)).toEqual(I485_CENTERS.map((c) => c.id));
    unmount();
    render(<Form start={{ route: "consular" }} />);
    expect(screen.queryByLabelText("Service center that took in the I-485")).toBeNull();
  });

  it("says what's worth adding without blocking anything", () => {
    render(<Form start={{ route: "adjustment", i485FiledOn: "2026-03-02" }} />);
    expect(screen.getByText("Worth adding, if you have it")).toBeTruthy();
    expect(screen.getByText(/The first three letters of your I-485 receipt/)).toBeTruthy();
  });
});

describe("the details and what you did", () => {
  const contacts = () => screen.getByRole("group", { name: "What you did to move the case" });

  it("adds a contact with what was done and its day, and removes it", () => {
    render(<Form />);
    fireEvent.click(within(contacts()).getByRole("button", { name: "Add something you did" }));
    const first = screen.getByRole("group", { name: "Contact 1" });
    fireEvent.change(within(first).getByLabelText("What you did"), { target: { value: "congressional" } });
    fireEvent.change(within(first).getByLabelText("The day"), { target: { value: "2026-08-02" } });
    expect(last.contacts).toEqual([{ on: "2026-08-02", kind: "congressional" }]);
    fireEvent.click(within(first).getByRole("button", { name: "Remove contact 1" }));
    expect(last.contacts).toBeNull();
  });

  it("asks how the interview went, and the move and the card on an adjustment", () => {
    render(<Form />);
    fireEvent.change(screen.getByLabelText("The interview"), { target: { value: "waived" } });
    expect(last.interview).toBe("waived");
    fireEvent.change(screen.getByLabelText("Case moved to a field office"), { target: { value: "2026-05-02" } });
    expect(last.officeMovedOn).toBe("2026-05-02");
    expect(screen.getByLabelText("Green card arrived in the mail")).toBeTruthy();
  });

  it("asks the premium request's day only once premium is picked", () => {
    render(<Form variant="case" />);
    expect(screen.queryByLabelText("Premium processing requested, if it was after filing")).toBeNull();
    fireEvent.click(screen.getByLabelText("Premium"));
    fireEvent.change(screen.getByLabelText("Premium processing requested, if it was after filing"), { target: { value: "2025-12-01" } });
    expect(last.premiumOn).toBe("2025-12-01");
  });

  it("asks premium or regular as a question, so a regular I-140 is saved as one, never as unsaid", () => {
    // Dec 8 2026: one tick box saved "regular" as "didn't say", and not one of 98 PERM-based reports said regular.
    render(<Form variant="case" />);
    const q = screen.getByRole("radiogroup", { name: "Did the I-140 have premium processing?" });
    fireEvent.click(within(q).getByLabelText("Regular, no premium"));
    expect(last.premium).toBe(false);
    expect(last.premiumOn).toBeNull();
    fireEvent.click(within(q).getByLabelText("Not sure"));
    expect(last.premium).toBeNull();
    fireEvent.click(within(q).getByLabelText("Premium"));
    expect(last.premium).toBe(true);
  });
});

describe("more than one RFE", () => {
  it("offers another RFE once the first has its form, and keeps it in the list", () => {
    render(<Form />);
    expect(screen.queryByRole("button", { name: "Add another RFE or notice" })).toBeNull();
    fireEvent.change(screen.getByLabelText("On which form"), { target: { value: "i140" } });
    fireEvent.click(screen.getByRole("button", { name: "Add another RFE or notice" }));
    const second = screen.getByRole("group", { name: "Another RFE or notice 1" });
    fireEvent.change(within(second).getByLabelText("On which form"), { target: { value: "i485" } });
    fireEvent.change(within(second).getByLabelText("RFE dated"), { target: { value: "2026-10-26" } });
    expect(last.moreRfes).toEqual([{ form: "i485", reason: null, issuedOn: "2026-10-26", respondedOn: null, outcome: null }]);
    fireEvent.click(within(second).getByRole("button", { name: "Remove another RFE or notice 1" }));
    expect(last.moreRfes).toBeNull();
  });
});

describe("a spouse's H-4", () => {
  for (const variant of ["open", "case"] as const) {
    it(`takes the four H-4 dates on the ${variant} form, each by its own label, on either route`, () => {
      render(<Form variant={variant} start={{ route: "consular" }} />);
      const h4 = screen.getByRole("group", { name: "A spouse's H-4 (optional)" });
      expect(within(h4).getByText(textContent(/so say how yours went in\. Left blank, the same filing day as the I-539 counts as filed with it\./))).toBeTruthy();
      fireEvent.change(within(h4).getByLabelText("H-4 extension (I-539) filed"), { target: { value: "2026-01-05" } });
      fireEvent.change(within(h4).getByLabelText("H-4 extension (I-539) approved"), { target: { value: "2026-07-01" } });
      fireEvent.change(within(h4).getByLabelText("H-4 work permit (I-765, category (c)(26)) filed"), { target: { value: "2026-01-05" } });
      fireEvent.change(within(h4).getByLabelText("H-4 work permit approved"), { target: { value: "2026-06-20" } });
      expect(last).toMatchObject({ h4FiledOn: "2026-01-05", h4ApprovedOn: "2026-07-01", h4EadFiledOn: "2026-01-05", h4EadApprovedOn: "2026-06-20" });
      fireEvent.change(within(h4).getByLabelText("H-4 work permit approved"), { target: { value: "" } });
      expect(last.h4EadApprovedOn).toBeNull();
      // How it went in is asked, and clearing the answer sends null so the saved route is removed.
      fireEvent.change(within(h4).getByLabelText("How the H-4 work permit was filed"), { target: { value: "alone" } });
      expect(last.h4EadRoute).toBe("alone");
      fireEvent.change(within(h4).getByLabelText("How the H-4 work permit was filed"), { target: { value: "" } });
      expect(last.h4EadRoute).toBeNull();
    });
  }
});
