import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { SignupSidePicker } from "../SignupSidePicker";

describe("which one are you, asked at sign-up", () => {
  it("offers both sides as one radio group and reports the pick", () => {
    const onChange = vi.fn();
    render(<SignupSidePicker value={null} onChange={onChange} missing={false} />);
    expect(screen.getByRole("group", { name: "Which one are you?" })).toBeInTheDocument();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(2);
    fireEvent.click(screen.getByRole("radio", { name: /Waiting on my green card/ }));
    expect(onChange).toHaveBeenCalledWith("waiting");
    fireEvent.click(screen.getByRole("radio", { name: /Managing cases/ }));
    expect(onChange).toHaveBeenLastCalledWith("managing");
  });

  it("marks the picked side and says when it's missing", () => {
    const { rerender } = render(<SignupSidePicker value="managing" onChange={() => {}} missing={false} />);
    expect(screen.getByRole("radio", { name: /Managing cases/ })).toBeChecked();
    expect(screen.queryByRole("alert")).toBeNull();
    rerender(<SignupSidePicker value={null} onChange={() => {}} missing />);
    expect(screen.getByRole("alert")).toHaveTextContent("Pick which one you are first.");
  });
});
