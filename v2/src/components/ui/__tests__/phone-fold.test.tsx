import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PageSection } from "@/components/data/PageSection";
import { PhonePart } from "@/components/ui/phone-part";

/** A screen of one width: every min-width query answers as it would there. */
function screenOf(width: number) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: width >= Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const PHONE = 390;
const COMPUTER = 1280;

function section(foldOnWide: boolean) {
  return render(
    <PageSection id="monthly" title="Each month" foldOnPhone foldOnWide={foldOnWide} foldLine="86,512 decided in August 2026.">
      <p>The long table</p>
    </PageSection>,
  ).container.querySelector("details")!;
}

describe("a part that folds on a computer too", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.location.hash = "";
  });

  it("stands shut on a computer with its figure under the heading and its content in the page", () => {
    screenOf(COMPUTER);
    const fold = section(true);
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")!.textContent).toContain("86,512 decided in August 2026.");
    expect(fold.querySelector("summary p")!.className).not.toContain("sm:hidden");
    expect(fold.querySelector("summary")!.hasAttribute("tabindex")).toBe(false);
    expect(fold.textContent).toContain("The long table");
  });

  it("leaves a section that folds on a phone alone on a computer", () => {
    screenOf(COMPUTER);
    const fold = section(false);
    expect(fold.open).toBe(true);
    expect(fold.querySelector("summary p")!.className).toContain("sm:hidden");
  });

  it("opens for a link to the section", () => {
    screenOf(COMPUTER);
    window.location.hash = "#monthly";
    expect(section(true).open).toBe(true);
  });

  it("shuts a computer-only part on a computer and leaves it open, with no handle, on a phone", () => {
    const part = () =>
      render(
        <PhonePart shutOn="wide" title="Every quarter" line="30 quarters.">
          <p id="inside">Rows</p>
        </PhonePart>,
      ).container.querySelector("details")!;
    screenOf(COMPUTER);
    expect(part().open).toBe(false);
    screenOf(PHONE);
    const onPhone = part();
    expect(onPhone.open).toBe(true);
    expect(onPhone.querySelector("summary")!.className).toContain("max-sm:hidden");
  });

  it("opens a computer-only part for a link to something inside it", () => {
    screenOf(COMPUTER);
    window.location.hash = "#inside";
    const { container } = render(
      <PhonePart shutOn="wide" title="Every quarter">
        <p id="inside">Rows</p>
      </PhonePart>,
    );
    expect(container.querySelector("details")!.open).toBe(true);
  });

  it("keeps a form's name on one line in the closed title and line", () => {
    screenOf(COMPUTER);
    const { container } = render(
      <PhonePart shutOn="wide" title="Where I-130s wait" line="Filed your I-485 by that day.">
        <p>Rows</p>
      </PhonePart>,
    );
    const kept = [...container.querySelectorAll("summary .whitespace-nowrap")].map((n) => n.textContent);
    expect(kept).toEqual(["I-130s", "I-485"]);
  });
});
