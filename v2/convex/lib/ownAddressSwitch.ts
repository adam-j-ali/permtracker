/**
 * Whether a signed-in account asking to follow something at its own proved address is started at once, with no
 * confirmation email (convex/lib/ownAddress.ts). The Privacy Policy's email alerts part shows its sentence from this
 * same switch (src/lib/__tests__/policy-covers-switches.test.ts), and the site carries it before Convex does. Off,
 * every sign-up takes the confirmation email.
 */
export const OWN_ADDRESS_STARTS_AT_ONCE: boolean = true;
