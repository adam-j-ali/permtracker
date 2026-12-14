/**
 * A support reply carries the person's own message under it, so it never arrives out of the blue; a notice to the
 * admin address never does.
 */
import { describe, expect, it } from "vitest";
import { render } from "react-email";

import { AdminEmail } from "../AdminEmail";

const QUOTED = { intro: "On December 10, 2026, Maria wrote:", text: "My case shows nothing since May.\n\nThanks" };

describe("the quote under a support reply", () => {
  it("shows the intro and the person's own words after the sign-off", async () => {
    // Arrange, Act
    const html = await render(<AdminEmail recipientName="Maria" subject="Re: My case" body="It moved today." quoted={QUOTED} />);
    // Assert
    const signOff = html.indexOf("The PERM Tracker team");
    expect(html.indexOf("On December 10, 2026, Maria wrote:")).toBeGreaterThan(signOff);
    expect(html).toContain("My case shows nothing since May.");
    expect(html).toContain("Thanks");
  });

  it("adds nothing without a quote, and never to a notice", async () => {
    const plain = await render(<AdminEmail recipientName="Maria" subject="Re: My case" body="It moved today." />);
    const notice = await render(<AdminEmail recipientName="" subject="Queue" body="Three waiting." kind="notice" quoted={QUOTED} />);
    expect(plain).not.toContain("wrote:");
    expect(notice).not.toContain("wrote:");
  });
});
