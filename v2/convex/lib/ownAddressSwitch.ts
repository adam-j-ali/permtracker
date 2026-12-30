/**
 * Whether a signed-in account asking to follow something at its own proved address is started at once, with no
 * confirmation email (convex/lib/ownAddress.ts). Off until the Privacy Policy's email alerts part says so; the page
 * shows that sentence from this same switch (src/lib/__tests__/policy-covers-switches.test.ts). Off, every sign-up
 * takes the confirmation email.
 */
export const OWN_ADDRESS_STARTS_AT_ONCE: boolean = false;
