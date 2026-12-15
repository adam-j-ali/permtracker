/**
 * The timeline form's National Visa Center steps (NVC_DATES): asked on a case finishing abroad, before its interview,
 * only once the Privacy Policy names them (NVC_TIMELINE_OPEN). While the switch is off the form shows none of them,
 * on either form, so it never sends one.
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
    get NVC_TIMELINE_OPEN() {
      return flag.open;
    },
  };
});

import { TimelineFormFields } from "../TimelineFormFields";

const LABELS = ["National Visa Center case created", "NVC welcome letter", "NVC fees paid", "DS-260 submitted", "Documentarily complete (DQ)"];

let last: TimelineInput = {};
/** "case": the PERM case page's road; "open": no road known. */
function Form({ start, variant }: { start: TimelineInput; variant: "open" | "case" }) {
  const [form, setForm] = useState<TimelineInput>(start);
  return (
    <TimelineFormFields
      uid="t"
      road={variant === "case" ? { route: null, basis: "employment", perm: true } : null}
      form={form}
      set={(k, v) =>
        setForm((f) => {
          last = { ...f, [k]: v };
          return last;
        })
      }
    />
  );
}

afterEach(() => {
  flag.open = false;
  last = {};
});

const boxes = () => LABELS.filter((l) => screen.queryByLabelText(l) !== null);

describe("with the switch off", () => {
  it("neither form asks for a National Visa Center step, abroad or at home", () => {
    for (const variant of ["open", "case"] as const) {
      for (const route of ["consular", "adjustment"] as const) {
        const { unmount, container } = render(<Form variant={variant} start={{ route, category: "eb2" }} />);
        expect(boxes(), `${variant} ${route}`).toEqual([]);
        expect(container.querySelector('[id*="nvc"], [id*="ds260"]'), `${variant} ${route}`).toBeNull();
        unmount();
      }
    }
  });
});

describe("with the switch on", () => {
  it("asks each step on a case finishing abroad, in State's order, before the interview", () => {
    flag.open = true;
    for (const variant of ["open", "case"] as const) {
      const { unmount } = render(<Form variant={variant} start={{ route: "consular", category: "eb2" }} />);
      const asked = [...LABELS, "Interview"].map((l) => screen.getByLabelText(l));
      for (let i = 1; i < asked.length; i++) {
        expect(asked[i - 1]!.compareDocumentPosition(asked[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${variant}: ${i}`).toBeTruthy();
      }
      unmount();
    }
  });

  it("keeps each day typed, and asks none on an adjustment", () => {
    flag.open = true;
    const { unmount } = render(<Form variant="open" start={{ route: "consular" }} />);
    fireEvent.change(screen.getByLabelText("DS-260 submitted"), { target: { value: "2025-03-01" } });
    expect(last.ds260SubmittedOn).toBe("2025-03-01");
    unmount();
    render(<Form variant="case" start={{ route: "adjustment", category: "eb2" }} />);
    expect(boxes()).toEqual([]);
  });

  it("clears the steps when the route moves to an adjustment, so no hidden day is sent", () => {
    flag.open = true;
    render(<Form variant="case" start={{ route: "consular", category: "eb2", nvcFeesPaidOn: "2025-02-10", ds260SubmittedOn: "2025-03-01" }} />);
    fireEvent.change(screen.getByLabelText("After the I-140"), { target: { value: "adjustment" } });
    expect(last).toMatchObject({ route: "adjustment", nvcFeesPaidOn: null, ds260SubmittedOn: null });
    expect(boxes()).toEqual([]);
  });
});
