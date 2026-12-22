import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import type { TimelineInput } from "@/lib/communityTimeline";
import { Papers } from "../TimelineFormFields";

function Form({ family = false, onForm }: { family?: boolean; onForm: (f: TimelineInput) => void }) {
  const [form, setForm] = useState<TimelineInput>({});
  onForm(form);
  return <Papers uid="t" form={form} family={family} set={(k, v) => setForm((f) => ({ ...f, [k]: v }))} />;
}

describe("papers beside a shared timeline", () => {
  it("asks each paper only its own days, and offers one of each", () => {
    let form: TimelineInput = {};
    render(<Form onForm={(f) => (form = f)} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a paper" }));
    fireEvent.change(screen.getByLabelText("Which paper"), { target: { value: "opt" } });
    expect(screen.getByLabelText("Card arrived")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Premium processing"), { target: { value: "no" } });
    expect(form.papers).toMatchObject([{ kind: "opt", premium: false }]);
    fireEvent.click(screen.getByRole("button", { name: "Add another" }));
    const second = within(screen.getByRole("group", { name: "Paper 2" }));
    expect(second.queryByRole("option", { name: "OPT work permit" })).toBeNull();
    fireEvent.change(second.getByLabelText("Which paper"), { target: { value: "perm-rfi" } });
    expect(second.getByLabelText("Answered")).toBeInTheDocument();
    expect(second.queryByLabelText("Premium processing")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove paper 1" }));
    expect(form.papers).toMatchObject([{ kind: "perm-rfi" }]);
  });

  it("asks a family case no employment paper", () => {
    render(<Form family onForm={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Add a paper" }));
    expect(screen.queryByRole("option", { name: /Supplement J|PERM/ })).toBeNull();
    expect(screen.getByRole("option", { name: "OPT work permit" })).toBeInTheDocument();
  });
});
