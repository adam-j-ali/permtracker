import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { BlockStatusChooser } from "../BlockStatusChooser";
import { blockFormChoices } from "@/lib/uscisSample";

const choices = blockFormChoices({
  "I-765": [{ grp: "approved", status: "", n: 600 }, { grp: "waiting", status: "", n: 400 }],
  "I-485": [{ grp: "approved", status: "", n: 100 }, { grp: "waiting", status: "", n: 300 }],
});
const lines = { all: "all line", "I-765": "work permit line", "I-485": "green card line" };

afterEach(() => window.history.replaceState(null, "", "/"));

describe("BlockStatusChooser", () => {
  it("opens on every form, with a choice for each form and its count", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    expect(screen.getByRole("button", { name: /All forms/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /^I-765.* 1,000$/ })).toBeTruthy();
    expect(screen.getAllByText("1,400").length).toBe(2); // the choice's count and the card's total
    expect(screen.getByText("all line")).toBeTruthy();
  });

  it("shows one form's card and line when it's chosen, and puts the form in the address", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-765/ }));
    expect(screen.getByRole("button", { name: /^I-765/ }).getAttribute("aria-pressed")).toBe("true");
    expect(document.body.textContent).toContain("Every I-765 case's status in IOE09358");
    expect(screen.getByText("work permit line")).toBeTruthy();
    expect(window.location.hash).toBe("#form=I-765");
    fireEvent.click(screen.getByRole("button", { name: /All forms/ }));
    expect(window.location.hash).toBe("");
  });

  it("opens on the form a shared link names", () => {
    window.history.replaceState(null, "", "/uscis-receipt-blocks/IOE09358#form=i-485");
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    expect(screen.getByRole("button", { name: /^I-485/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("green card line")).toBeTruthy();
  });
});

describe("BlockStatusChooser with many forms", () => {
  const many = blockFormChoices(
    Object.fromEntries(["I-765", "I-485", "I-130", "I-129", "I-140", "I-90", "N-400", "I-751"].map((f, i) => [f, [{ grp: "approved", status: "", n: 1000 - i * 100 }]])),
  );
  const manyLines = Object.fromEntries(many.map((c) => [c.key, `${c.key} line`]));

  it("gives every form together and the five commonest a button, and the rest one list", () => {
    render(<BlockStatusChooser block="IOE09377" asOf="2026-11-26" every choices={many} lines={manyLines} />);
    const formButtons = () => within(screen.getByRole("list", { name: /Which form/ })).getAllByRole("button");
    expect(formButtons().length).toBe(6);
    const list = screen.getByRole("combobox", { name: /More forms/ });
    fireEvent.change(list, { target: { value: "N-400" } });
    expect(document.body.textContent).toContain("N-400 line");
    expect(window.location.hash).toBe("#form=N-400");
    // The form picked from the list joins the buttons, picked, so it can be taken off again.
    const pressed = formButtons().filter((b) => b.getAttribute("aria-pressed") === "true");
    expect(pressed.map((b) => b.textContent)).toEqual([expect.stringMatching(/^N-400/)]);
    expect((list as HTMLSelectElement).value).toBe("");
    fireEvent.click(pressed[0]!);
    expect(window.location.hash).toBe("");
    expect(formButtons().length).toBe(6);
  });
});

describe("BlockStatusChooser with several forms at once", () => {
  // Nov 27 2026: "can the page look at both I-485 and EAD for example? ... can u mix and match?"

  it("puts each picked form on one card, one bar each with its own count, never one sum", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-765/ }));
    fireEvent.click(screen.getByRole("button", { name: /^I-485/ }));
    expect(screen.getByRole("button", { name: /^I-765/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /^I-485/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /All forms/ }).getAttribute("aria-pressed")).toBe("false");
    expect(document.body.textContent).toContain("Every I-765 and I-485 case's status in IOE09358");
    expect(screen.getByRole("img", { name: /^The I-765 cases in IOE09358 by status: Approved 60%, Waiting 40%/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /^The I-485 cases in IOE09358 by status: Approved 25%, Waiting 75%/ })).toBeTruthy();
    expect(screen.getByText("1,000 cases")).toBeTruthy();
    expect(screen.getByText("400 cases")).toBeTruthy();
    expect(screen.getAllByText("1,400").length).toBe(1); // only every form's own button
    expect(window.location.hash).toBe("#form=I-765,I-485");
  });

  it("names each form's figures in the line people paste, and opens the page on the same picks", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-485/ }));
    fireEvent.click(screen.getByRole("button", { name: /^I-765/ }));
    const text = document.body.textContent ?? "";
    expect(text).toContain("I-485 (green card) cases: 400, approved 25%, waiting 75%");
    expect(text).toContain("I-765 (work permit) cases: 1,000, approved 60%, waiting 40%");
    expect(text).toContain("permtracker.app/uscis-receipt-blocks/IOE09358#form=I-485,I-765");
  });

  it("tells the rest of the page the first form picked", () => {
    const seen: string[] = [];
    const on = (e: Event) => seen.push(String((e as CustomEvent<string>).detail));
    window.addEventListener("pt-block-form", on);
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-485/ }));
    fireEvent.click(screen.getByRole("button", { name: /^I-765/ }));
    fireEvent.click(screen.getByRole("button", { name: /^I-485/ }));
    window.removeEventListener("pt-block-form", on);
    expect(seen).toEqual(["I-485", "I-485", "I-765"]);
  });

  it("opens on the forms a shared link names, in its order", () => {
    window.history.replaceState(null, "", "/uscis-receipt-blocks/IOE09358#form=I-485,I-765");
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    expect(document.body.textContent).toContain("Every I-485 and I-765 case's status in IOE09358");
  });

  it("says when a shared link names a form this block has too few cases of", () => {
    window.history.replaceState(null, "", "/uscis-receipt-blocks/IOE09358#form=I-130,I-765");
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    expect(screen.getByRole("button", { name: /^I-765/ }).getAttribute("aria-pressed")).toBe("true");
    const tooFew = () => screen.queryAllByRole("status").filter((el) => /Too few/.test(el.textContent ?? ""));
    expect(tooFew().map((el) => el.textContent)).toEqual(["Too few I-130 cases checked in IOE09358 to show."]);
    fireEvent.click(screen.getByRole("button", { name: /^I-485/ }));
    expect(tooFew()).toEqual([]);
  });

  it("goes back to one form's card when the other is taken off", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={choices} lines={lines} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-765/ }));
    fireEvent.click(screen.getByRole("button", { name: /^I-485/ }));
    fireEvent.click(screen.getByRole("button", { name: /^I-765/ }));
    expect(document.body.textContent).toContain("Every I-485 case's status in IOE09358");
    expect(screen.getByText("green card line")).toBeTruthy();
    expect(window.location.hash).toBe("#form=I-485");
  });
});

describe("BlockStatusChooser on a form decided on another form's receipt", () => {
  // Nov 27 2026: a group read IOE09358's I-485J card (over 99% waiting) as the block's green cards stuck for 9 months.
  // USCIS decides an I-485J on its own (Policy Manual Vol 7 Part E Ch 5), but its public page almost never moves the
  // receipt: on Nov 30 2026 every one of 1,252 sampled J's whose I-485 was approved still read "Case Was Received", and
  // people who filed online report the J closed in their own account with an approval notice under Documents.
  const withJ = blockFormChoices({
    "I-485": [{ grp: "approved", status: "", n: 500 }, { grp: "waiting", status: "", n: 500 }],
    "I-485J": [{ grp: "waiting", status: "", n: 90 }],
  });
  it("says so on the I-485J card, and its button shows the I-485 figures beside it", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={withJ} lines={{}} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-485J/ }));
    expect(document.body.textContent).toContain("even after the I-485 filed with it was approved");
    fireEvent.click(screen.getByRole("button", { name: "Show the I-485 figures" }));
    expect(screen.getByRole("button", { name: /^I-485 / }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /^I-485J/ }).getAttribute("aria-pressed")).toBe("true");
    // A mixed card keeps the I-485J's note, and the button is gone once the I-485 is showing.
    expect(document.body.textContent).toContain("even after the I-485 filed with it was approved");
    expect(screen.queryByRole("button", { name: "Show the I-485 figures" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^I-485J/ }));
    expect(document.body.textContent).not.toContain("even after the I-485 filed with it was approved");
  });

  it("reads 'Not updated by USCIS' for the I-485J's cases, and says what a person's own account may show", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={withJ} lines={{}} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-485J/ }));
    const text = document.body.textContent ?? "";
    expect(screen.getByRole("img", { name: /Not updated by USCIS 100%/ })).toBeTruthy();
    expect(text).not.toMatch(/\bWaiting\b/);
    expect(text).toContain("USCIS does decide an I-485J on its own, sometimes months before the I-485");
    expect(text).toContain('report theirs shown as "Case closed", with an approval notice under Documents');
    expect(text).toContain('So "Case Was Received" here doesn\'t mean it\'s still pending.');
    expect(text).not.toMatch(/none shows an approval|which way it went/);
  });

  it("keeps the note and the word on the I-485J's bar when it shares a card with another form", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={withJ} lines={{}} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-485 / }));
    fireEvent.click(screen.getByRole("button", { name: /^I-485J/ }));
    expect(screen.getByRole("img", { name: /^The I-485J cases in IOE09358 by status: Not updated by USCIS 100%/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /^The I-485 cases in IOE09358 by status: Approved 50%, Waiting 50%/ })).toBeTruthy();
    expect(document.body.textContent).toContain("even after the I-485 filed with it was approved");
  });
  it("says nothing of the kind on a form decided on its own receipt", () => {
    render(<BlockStatusChooser block="IOE09358" asOf="2026-11-27" every choices={withJ} lines={{}} />);
    fireEvent.click(screen.getByRole("button", { name: /^I-485 / }));
    expect(document.body.textContent).not.toContain("USCIS does decide");
  });
});
