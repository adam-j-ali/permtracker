/** A denial and an I-130's interview on the share form: asked only once their switches are on, on the roads that have them. */
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TimelineInput } from "@/lib/communityTimeline";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/communityTimeline")>();
  return {
    ...real,
    get DENIED_DATES_OPEN() {
      return flag.open;
    },
    get I130_INTERVIEW_OPEN() {
      return flag.open;
    },
  };
});

import { TimelineFormFields } from "../TimelineFormFields";
import { TimelineQuestions } from "../TimelineQuestions";

function Form({ start, guided = false }: { start: TimelineInput; guided?: boolean }) {
  const [form, setForm] = useState<TimelineInput>(start);
  const set = <K extends keyof TimelineInput>(k: K, v: TimelineInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <>
      {guided ? <TimelineQuestions uid="t" form={form} set={set} finish={null} review={0} /> : <TimelineFormFields uid="t" road={null} form={form} set={set} />}
      <output data-testid="kept">{JSON.stringify(form)}</output>
    </>
  );
}
const NIW: TimelineInput = { category: "eb2-niw", route: "adjustment", i140FiledOn: "2025-01-10" };

afterEach(() => {
  flag.open = false;
});

describe("the days that count only in the figures, on the share form", () => {
  it("aren't asked while their switches are off", () => {
    render(<Form start={NIW} />);
    render(<Form start={NIW} guided />);
    expect(screen.queryByLabelText("I-140 denied")).toBeNull();
    expect(screen.queryByText("A denial from USCIS")).toBeNull();
  });

  it("asks a job case for a denial and a family case for the I-130's interview", () => {
    flag.open = true;
    const job = render(<Form start={NIW} />);
    fireEvent.change(screen.getByLabelText("I-140 denied"), { target: { value: "2025-09-01" } });
    expect(screen.getByTestId("kept").textContent).toContain('"i140DeniedOn":"2025-09-01"');
    expect(screen.queryByLabelText("Interview on the I-130")).toBeNull();
    job.unmount();
    render(<Form start={{ category: "f2a", route: "consular" }} />);
    expect(screen.getByLabelText("Interview on the I-130")).toBeTruthy();
    expect(screen.queryByLabelText("I-485 denied")).toBeNull();
  });

  it("gives a denial its own screen among the extras, saying it's never listed", () => {
    flag.open = true;
    const { container } = render(<Form start={{ ...NIW, i140DeniedOn: "2025-09-01" }} guided />);
    expect(container.textContent).toContain("A denial from USCIS");
    expect(container.textContent).toContain("When did USCIS deny it?");
    expect(container.textContent).toContain("A timeline with one is never on a public list.");
  });
});
