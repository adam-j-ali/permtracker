/**
 * Who a held interview was for (INTERVIEW_FOR): asked on the share form only once the Privacy Policy names it, only
 * for an interview that was held, and cleared when the answer changes.
 */
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TimelineInput } from "@/lib/communityTimeline";

const flag = vi.hoisted(() => ({ open: false, covered: false }));
vi.mock("@/lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/communityTimeline")>();
  return {
    ...real,
    get INTERVIEW_FOR_OPEN() {
      return flag.open;
    },
    get INTERVIEW_COVERED_OPEN() {
      return flag.covered;
    },
  };
});

import { TimelineFormFields } from "../TimelineFormFields";
import { TimelineQuestions } from "../TimelineQuestions";

function Form({ start }: { start?: TimelineInput }) {
  const [form, setForm] = useState<TimelineInput>({ category: "eb2", route: "adjustment", interview: "held", ...start });
  return (
    <>
      <TimelineFormFields uid="t" road={null} form={form} set={(k, v) => setForm((f) => ({ ...f, [k]: v }))} />
      <output data-testid="kept">{String(form.interviewFor)}</output>
      <output data-testid="covered">{String(form.interviewCovered)}</output>
    </>
  );
}

afterEach(() => {
  flag.open = false;
  flag.covered = false;
});

describe("one interview for the I-130 and the I-485", () => {
  const TICK = { name: "One interview covered both the I-130 and the I-485" };
  const FAMILY: TimelineInput = { category: "family-ir" };

  it("isn't asked while its switch is off", () => {
    render(<Form start={FAMILY} />);
    expect(screen.queryByRole("checkbox", TICK)).toBeNull();
  });

  it("is on the guided form's interview screen, and among the answers at the end", () => {
    const kept: TimelineInput = { category: "family-ir", route: "adjustment", interview: "held", interviewCovered: "both" };
    const off = render(<TimelineQuestions uid="q" form={kept} set={() => {}} finish={null} review={0} />);
    expect(off.container.textContent).not.toContain(TICK.name);
    off.unmount();
    flag.covered = true;
    const { container } = render(<TimelineQuestions uid="q" form={kept} set={() => {}} finish={null} review={0} />);
    expect(container.querySelectorAll('input[type="checkbox"]:checked')).toHaveLength(1);
    expect(container.textContent).toContain("What it covered");
  });

  it("is a tick on a family-based timeline finishing in the US, once the interview was held", () => {
    flag.covered = true;
    for (const start of [{}, { ...FAMILY, route: "consular" }, { ...FAMILY, interview: "waived" }, { ...FAMILY, interview: null }]) {
      const { unmount } = render(<Form start={start} />);
      expect(screen.queryByRole("checkbox", TICK), JSON.stringify(start)).toBeNull();
      unmount();
    }
    render(<Form start={FAMILY} />);
    fireEvent.click(screen.getByRole("checkbox", TICK));
    expect(screen.getByTestId("covered").textContent).toBe("both");
    fireEvent.click(screen.getByRole("checkbox", TICK));
    expect(screen.getByTestId("covered").textContent).toBe("null");
    fireEvent.click(screen.getByRole("checkbox", TICK));
    fireEvent.change(screen.getByLabelText("The interview"), { target: { value: "waived" } });
    expect(screen.getByTestId("covered").textContent).toBe("null");
  });
});

describe("who the interview was for", () => {
  it("isn't asked while its switch is off", () => {
    render(<Form />);
    expect(screen.queryByLabelText("Who the interview was for")).toBeNull();
  });

  it("is asked of a held interview and cleared with it", () => {
    flag.open = true;
    render(<Form />);
    fireEvent.change(screen.getByLabelText("Who the interview was for"), { target: { value: "family" } });
    expect(screen.getByTestId("kept").textContent).toBe("family");
    fireEvent.change(screen.getByLabelText("The interview"), { target: { value: "waived" } });
    expect(screen.queryByLabelText("Who the interview was for")).toBeNull();
    expect(screen.getByTestId("kept").textContent).toBe("null");
  });
});
