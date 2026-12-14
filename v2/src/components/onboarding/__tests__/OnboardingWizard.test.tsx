import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const onboarding = vi.hoisted(() => ({ step: "create_case" as string | null }));
vi.mock("../OnboardingProvider", () => ({
  useOnboarding: () => ({
    step: onboarding.step,
    side: "managing",
    showWizard: true,
    advanceWizardStep: vi.fn(),
    skipWizard: vi.fn(),
    startTour: vi.fn(),
    skipTour: vi.fn(),
  }),
}));
// The steps have their own tests; here only which screen opens and the bar over it.
vi.mock("../steps/RoleStep", () => ({ RoleStep: () => <p>role body</p> }));
vi.mock("../steps/CreateCaseStep", () => ({ CreateCaseStep: () => <p>case body</p> }));
vi.mock("../steps/ValuePreviewStep", () => ({ ValuePreviewStep: () => <p>preview body</p> }));
vi.mock("../steps/CompletionStep", () => ({ CompletionStep: () => <p>done body</p> }));

import { OnboardingWizard } from "../OnboardingWizard";

/**
 * The case manager's setup asks its easy question first (which job), never a welcome screen before it, under the bar the
 * waiting side's setup draws: never empty, counting down to their dashboard.
 */
describe("OnboardingWizard on the case manager's side", () => {
  it.each([null, "welcome"])("opens on the job question for a stored step of %s, with the account counted made", (step) => {
    onboarding.step = step;
    render(<OnboardingWizard />);
    expect(screen.getByText("role body")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: "Setup" });
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeGreaterThan(20);
    expect(bar).toHaveAttribute("aria-valuetext", "Account made. Question 1 of 3.");
  });

  it.each([
    ["create_case", "case body", "2 to go. Question 2 of 3."],
    ["value_preview", "preview body", "Last one. Question 3 of 3."],
    ["completion", "done body", "All set"],
  ])("counts down on %s", (step, body, words) => {
    onboarding.step = step;
    render(<OnboardingWizard />);
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Setup" })).toHaveAttribute("aria-valuetext", words);
  });
});
