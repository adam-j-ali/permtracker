/**
 * The words of a law firm's claim emails, one set for the HTML (src/emails/FirmClaimEmail.tsx) and the plain-text part
 * (convex/firmClaims.ts), so the two can't say different things. The firm's name comes from our records.
 */
export type FirmClaimEmailKind = "confirm" | "approved" | "published" | "declined" | "edit";

export interface FirmClaimWords {
  title: string;
  preview: string;
  body: string;
  button: string;
}

export interface FirmClaimFacts {
  kind: FirmClaimEmailKind;
  firmName: string;
  /** confirm only: whether DOL's files already tie the address's domain to the firm. */
  domainVerified?: boolean;
  /** declined only: the admin's reason, if one was given. */
  reason?: string;
}

export function firmClaimWords({ kind, firmName, domainVerified = false, reason }: FirmClaimFacts): FirmClaimWords {
  switch (kind) {
    case "confirm":
      return {
        title: "Confirm your claim on this law firm's page",
        preview: `Confirm your claim on the page for ${firmName} on PERM Tracker.`,
        body: domainVerified
          ? "Confirm, and we'll check your profile before it goes up on the firm's page. It sits next to DOL's figures, marked as the firm's own words, and we'll email you when it's up."
          : "Confirm and we'll check the claim by hand, because DOL's files don't tie this address's domain to the firm. We'll email you when it's done.",
        button: "Confirm the claim",
      };
    case "approved":
      return {
        title: "Your claim is approved",
        preview: `Your claim on the page for ${firmName} is approved.`,
        body: "We checked your claim and your profile is up on the firm's page, marked as the firm's own words. You can change it or take it down here.",
        button: "Edit the profile",
      };
    case "published":
      return {
        title: "Your changes are up",
        preview: `Your changes to the page for ${firmName} are up.`,
        body: "We read your changes and they're up on the firm's page, marked as the firm's own words. You can change them or take the profile down here.",
        button: "Edit the profile",
      };
    case "declined":
      return {
        title: "Your changes need another look",
        preview: `Your changes to the page for ${firmName} need another look.`,
        body: `We didn't put your latest changes up${reason ? `: ${reason}` : "."} The firm's page shows what it showed before. Your changes are on the edit page to fix and send again.`,
        button: "Fix and send again",
      };
    case "edit":
      return {
        title: "Your link to edit the firm's profile",
        preview: `Edit the profile for ${firmName} on PERM Tracker.`,
        body: "Here's your link to change the firm's profile or take it down.",
        button: "Edit the profile",
      };
  }
}
