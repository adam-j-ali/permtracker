// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CasePromises } from "../CasePromises";

describe("what a case box promises", () => {
  it("names DOL on a PERM case's own box", () => {
    render(<CasePromises />);
    expect(screen.getByText("An email when DOL moves it")).toBeInTheDocument();
  });

  it("names no agency on the homepage's box, which takes a USCIS receipt too", () => {
    render(<CasePromises anyNumber />);
    expect(screen.getByText("An email when it moves")).toBeInTheDocument();
    expect(screen.queryByText(/DOL/)).toBeNull();
  });
});
