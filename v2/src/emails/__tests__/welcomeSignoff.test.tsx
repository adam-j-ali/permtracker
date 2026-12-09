// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "react-email";

import { WelcomeEmail } from "../WelcomeEmail";

/**
 * The welcome email is signed by the team, like the articles' bylines (the
 * owner's call, Oct 2 2026). It had signed off with a person's first name.
 */
describe("WelcomeEmail sign-off", () => {
  it("is signed by the team and names no person", async () => {
    const html = await render(WelcomeEmail({ ...WelcomeEmail.PreviewProps }));
    expect(html).toContain("The PERM Tracker team");
    expect(html).not.toMatch(/Sabrina/);
  });
});

describe("WelcomeEmail sides", () => {
  it("speaks to someone waiting on a green card, and to someone managing cases", async () => {
    const waiting = await render(WelcomeEmail({ userName: "Pat", side: "waiting" }));
    expect(waiting).toContain("Open your green card");
    expect(waiting).toContain("/dashboard");
    expect(waiting).not.toContain("/cases/new");
    const managing = await render(WelcomeEmail({ userName: "Pat", side: "managing" }));
    expect(managing).toContain("Create your first case");
    expect(managing).toContain("/cases/new");
  });

  it("asks for a review with five boxes, each keeping the score and where it was asked", async () => {
    const html = await render(WelcomeEmail({ userName: "Pat", side: "waiting" }));
    for (const n of [1, 2, 3, 4, 5]) expect(html).toContain(`/reviews?from=welcome-email&amp;r=${n}#write`);
  });
});
