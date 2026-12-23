/**
 * The code Google sign-in brings back in `?code=`, as Convex Auth makes it: eight digits (userOAuth.ts in
 * node_modules/@convex-dev/auth, held by googleCode.test.ts). Convex Auth's middleware would take any `?code=` for one:
 * a link to a USCIS account code (/uscis-account-reader?code=FTA1) was traded as a sign-in, refused, and came back with
 * the code gone and the reader signed out.
 */
export function isGoogleSignInCode(code: string | null): boolean {
  return code !== null && /^\d{8}$/.test(code);
}
