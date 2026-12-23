/**
 * The reader's own receipt number, carried to a block's list in this browser tab alone (sessionStorage), so its row can
 * be marked without the number going into an address, an event or a request.
 */

const KEY = "your-receipt";
const WHOLE = /^[A-Z]{3}\d{10}$/;

/** A whole receipt number as the lists print it, or null for anything else. */
const whole = (input: string): string | null => {
  const r = input.replace(/[\s-]/g, "").toUpperCase();
  return WHOLE.test(r) ? r : null;
};

/** Keeps the number the reader just looked up; anything that isn't one whole number forgets the last. */
export function rememberReceipt(input: string): void {
  try {
    const r = whole(input);
    if (r) window.sessionStorage.setItem(KEY, r);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage refused (private browsing): nothing is marked.
  }
}

export function rememberedReceipt(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
