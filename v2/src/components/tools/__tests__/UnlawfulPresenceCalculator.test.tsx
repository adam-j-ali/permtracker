import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/readerToday", () => ({ readerToday: () => "2026-12-26" }));

import { UnlawfulPresenceCalculator } from "../UnlawfulPresenceCalculator";

const tick = (name: RegExp | string) => fireEvent.click(screen.getByRole("checkbox", { name }));

describe("the unlawful presence calculator", () => {
  beforeEach(() => {
    render(<UnlawfulPresenceCalculator />);
    fireEvent.change(screen.getByLabelText("I-94 end date"), { target: { value: "2025-03-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    fireEvent.change(screen.getByLabelText("Day you left"), { target: { value: "2026-08-14" } });
  });

  it("gives no date until the list is answered", () => {
    expect(document.body).not.toHaveTextContent("2036");
    expect(document.body).toHaveTextContent("Answer the list above");
    tick("None of these");
    expect(document.body).toHaveTextContent("The 10-year bar applies through August 14, 2036.");
  });

  it("takes the date away for anything on the list, and brings it back only on None of these", () => {
    tick("None of these");
    tick(/asylum or TPS/);
    expect(screen.getByRole("checkbox", { name: "None of these" })).not.toBeChecked();
    expect(document.body).toHaveTextContent("Ask an immigration attorney. We can't give you a date.");
    expect(document.body).not.toHaveTextContent("2036");
    tick(/asylum or TPS/);
    expect(document.body).not.toHaveTextContent("2036");
  });

  it("gives no date for D/S", () => {
    tick("None of these");
    fireEvent.click(screen.getByRole("button", { name: /D\/S/ }));
    expect(document.body).toHaveTextContent("Ask an immigration attorney.");
    expect(document.body).not.toHaveTextContent("2036");
  });
});
