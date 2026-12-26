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
    get CONSULATE_STEPS_OPEN() {
      return flag.open;
    },
    get INTERVIEW_SCHEDULED_OPEN() {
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

describe("the days with a rule of their own, on the share form", () => {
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

  it("asks when the interview was scheduled beside one that was held, or as an extra while it's ahead, never both", () => {
    const start: TimelineInput = { category: "eb2", route: "adjustment", i485FiledOn: "2025-01-10" };
    const box = /told you it was scheduled/;
    const ahead = "An interview that's scheduled and still ahead";
    render(<Form start={{ ...start, interviewOn: "2025-09-03" }} guided />).unmount();
    flag.open = true;
    const waiting = render(<Form start={start} guided />);
    expect(screen.queryByLabelText(box)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: ahead, hidden: true }));
    fireEvent.change(screen.getByLabelText(box), { target: { value: "2025-08-01" } });
    expect(screen.getByTestId("kept").textContent).toContain('"interviewScheduledOn":"2025-08-01"');
    fireEvent.click(screen.getByRole("button", { name: "Held", hidden: true }));
    expect(screen.getAllByLabelText(box)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: ahead, hidden: true })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Waived/, hidden: true }));
    expect(screen.queryByLabelText(box)).toBeNull();
    expect(screen.getByTestId("kept").textContent).toContain('"interviewScheduledOn":null');
    waiting.unmount();
    render(<Form start={{ ...start, interviewOn: "2025-09-03" }} />);
    expect(screen.getByLabelText(box)).toBeTruthy();
  });

  it("gives a denial its own screen among the extras, saying what a listed row shows", () => {
    flag.open = true;
    const { container } = render(<Form start={{ ...NIW, i140DeniedOn: "2025-09-01" }} guided />);
    expect(container.textContent).toContain("A denial from USCIS");
    expect(container.textContent).toContain("When did USCIS deny it?");
    expect(container.textContent).toContain("its row shows the denial too, as days from filing: never the date.");
  });

  it("asks the consulate's steps abroad alone, and clears them when the road turns", () => {
    const abroad: TimelineInput = { category: "eb3", route: "consular", interviewOn: "2026-03-02", greenCardOn: "2026-05-01" };
    render(<Form start={abroad} />).unmount();
    flag.open = true;
    const home = render(<Form start={NIW} />);
    expect(screen.queryByLabelText("Passport back with the visa")).toBeNull();
    home.unmount();
    render(<Form start={abroad} />);
    fireEvent.change(screen.getByLabelText("Why the 221(g)"), { target: { value: "documents" } });
    fireEvent.change(screen.getByLabelText("Passport back with the visa"), { target: { value: "2026-05-06" } });
    expect(screen.getByTestId("kept").textContent).toContain('"holdReason":"documents","passportReturnedOn":"2026-05-06"');
    fireEvent.change(screen.getByLabelText("After the I-140"), { target: { value: "adjustment" } });
    expect(screen.getByTestId("kept").textContent).toContain('"holdReason":null,"passportReturnedOn":null');
  });

  it("gives a 221(g), and the passport with the entry, a screen each, and lists every answer at the end", () => {
    const abroad: TimelineInput = {
      category: "eb3", route: "consular", interviewOn: "2026-03-02", greenCardOn: "2026-05-01",
      consularAdminProcessingOn: "2026-03-02", holdReason: "admin", usEntryOn: "2026-06-10",
    };
    const off = render(<Form start={abroad} guided />);
    expect(off.container.textContent).not.toContain("When did your passport come back");
    off.unmount();
    flag.open = true;
    const { container } = render(<Form start={abroad} guided />);
    expect(container.textContent).toContain("its row shows them too, as days from filing: never the dates or the reason.");
    expect(container.textContent).toContain("Your 221(g) at the consulate");
    expect(container.textContent).toContain("When did your passport come back, and when did you enter the US?");
    expect(container.textContent).toContain("Entered the US");
    expect(container.textContent).toContain("Administrative processing");
  });
});
