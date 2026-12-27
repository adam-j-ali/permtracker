/**
 * The one rule for the name an email greets with: a first name, never the whole
 * name. A name typed all in one case is fixed, and an initial isn't a name.
 */
const WORD = /^[\p{L}][\p{L}\p{M}'’-]*$/u;
const INITIAL = /^[a-z]$/i;

function tidy(word: string): string | null {
  const w = word.replace(/^["'(]+|["'),]+$/g, "");
  if (INITIAL.test(w) || !WORD.test(w)) return null;
  // Keep a name typed in mixed case ("McKenna"); fix one typed all in one case.
  if (w === w.toLowerCase() || w === w.toUpperCase()) {
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }
  return w;
}

/** The first name in a whole one, or null when nothing in it reads as a name. */
export function firstNameOf(fullName: string | null | undefined): string | null {
  const display = (fullName || "").trim();
  // "Doe, Jane" puts the first name second.
  const parts = display.includes(",") ? display.split(",").slice(1).join(" ").trim().split(/\s+/) : display.split(/\s+/);
  for (const p of parts) {
    const name = tidy(p);
    if (name) return name;
  }
  return null;
}

/** An account's first name: the one saved in Settings, else the one it signed up with. */
export const accountFirstName = (profile: { fullName?: string } | null | undefined, user: { name?: string } | null | undefined): string | null =>
  firstNameOf(profile?.fullName) ?? firstNameOf(user?.name);

/**
 * The name to greet someone we may know only by an address: their first name, else a name read from the address, else
 * "there". The address's whole local part ("jane.doe") reads as a username, not a greeting.
 */
export function replyGreetingName(fromName: string | null | undefined, fromEmail: string): string {
  const name = firstNameOf(fromName);
  if (name) return name;
  const local = (fromEmail.split("@")[0] || "").split(/[._+\-0-9]+/)[0] || "";
  return tidy(local) || "there";
}
