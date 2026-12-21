import { readFileSync } from "node:fs";
import { join } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const capture = vi.fn();
vi.mock("@/lib/analytics", () => ({ analytics: { capture: (...a: unknown[]) => capture(...a) } }));

const { LookupQuestion } = await import("../LookupQuestion");

afterEach(() => capture.mockReset());

/**
 * The Privacy Policy says the after-lookup answer is counted through PostHog and never joined to the case number
 * looked up or to an email: the event carries the answer and which lookup asked, nothing else.
 */
describe("the one question after a lookup", () => {
  it("sends only the answer and the lookup's kind, and says thanks", () => {
    render(<LookupQuestion source="perm-case" />);
    fireEvent.click(screen.getByRole("button", { name: "Someone in my family" }));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("lookup_question_answered", { question: "whose-case", answer: "family", source: "perm-case" });
    expect(screen.getByRole("status")).toHaveTextContent("Thanks");
  });

  it("goes away on Skip and sends nothing", () => {
    render(<LookupQuestion source="uscis-receipt" />);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(capture).not.toHaveBeenCalled();
    expect(screen.queryByText("Who is this case for?")).toBeNull();
  });

  it("is named in the Privacy Policy with the approved words", () => {
    const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8")
      .replace(/&apos;/g, "'")
      .replace(/\s+/g, " ");
    expect(page).toContain(
      "After a case lookup we may ask one optional question, such as which step you're at. Your answer is counted with everyone else's through PostHog, our analytics provider, and isn't joined to the case number you looked up or to your email.",
    );
  });
});
