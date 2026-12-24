/**
 * Who a held interview was for (INTERVIEW_FOR): asked on the share form only once the Privacy Policy names it, only
 * for an interview that was held, and cleared when the answer changes.
 */
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TimelineInput } from "@/lib/communityTimeline";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/communityTimeline")>();
  return {
    ...real,
    get INTERVIEW_FOR_OPEN() {
      return flag.open;
    },
  };
});

import { TimelineFormFields } from "../TimelineFormFields";

function Form() {
  const [form, setForm] = useState<TimelineInput>({ category: "eb2", route: "adjustment", interview: "held" });
  return (
    <>
      <TimelineFormFields uid="t" road={null} form={form} set={(k, v) => setForm((f) => ({ ...f, [k]: v }))} />
      <output data-testid="kept">{String(form.interviewFor)}</output>
    </>
  );
}

afterEach(() => {
  flag.open = false;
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
