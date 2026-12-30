/**
 * The build switch for keeping a visitor's cookie, so a later sign-in joins the visit to the account and the account
 * records how it found the site. It goes on only once the Privacy Policy's text for it is live: the policy and the
 * terms print that text from this same switch.
 */
export const VISIT_LINKS_ON: boolean = process.env.NEXT_PUBLIC_VISIT_LINKS === "1";
