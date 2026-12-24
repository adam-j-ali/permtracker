/**
 * The address an alert form just used, on its way to the sign-up or sign-in page: this tab's session storage, never
 * the link, and gone once read.
 */
export const HANDED_EMAIL_KEY = "pt:signup-email";

export function handEmailOver(email: string): void {
  try {
    window.sessionStorage.setItem(HANDED_EMAIL_KEY, email);
  } catch {
    // Storage refused (a private window): the page simply starts with an empty box.
  }
}

/** The address handed over, or null. Reading it takes it. */
export function takeHandedEmail(): string | null {
  try {
    const email = window.sessionStorage.getItem(HANDED_EMAIL_KEY);
    window.sessionStorage.removeItem(HANDED_EMAIL_KEY);
    return email || null;
  } catch {
    return null;
  }
}
