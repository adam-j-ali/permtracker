import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AuthAudienceLine, AUTH_AUDIENCE } from "../AuthAudienceLine";
import { SIGNUP_LINES, SignupLine } from "../SignupPicture";
import { clearSignupSide, saveSignupSide } from "@/lib/onboarding/signupSide";
import { metadata as loginMetadata } from "@/app/(site)/(auth)/login/page";
import { metadata as signupMetadata } from "@/app/(site)/(auth)/signup/page";

/**
 * Sign-in says it's for both audiences: the person waiting on their own case and the people managing cases. Sign-up says
 * what an account does for the side the person picked, the waiting side's until they pick.
 */
describe("who an account is for", () => {
  afterEach(() => clearSignupSide());

  it("sign-in names both audiences in one line", () => {
    render(<AuthAudienceLine />);
    expect(screen.getByText(AUTH_AUDIENCE)).toBeInTheDocument();
    expect(AUTH_AUDIENCE).toMatch(/your own case/i);
    expect(AUTH_AUDIENCE).toMatch(/case you manage/i);
    expect(String(loginMetadata.description)).toMatch(/your own case.*case you manage/i);
  });

  it("sign-up says what an account does for the side picked", () => {
    render(<SignupLine />);
    expect(screen.getByText(SIGNUP_LINES.waiting)).toBeInTheDocument();
    act(() => saveSignupSide("managing"));
    expect(screen.getByText(SIGNUP_LINES.managing)).toBeInTheDocument();
  });

  it("and sign-up's description says both", () => {
    expect(String(signupMetadata.description)).toMatch(/watch your case.*Managing cases\?/i);
  });
});
