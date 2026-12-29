/**
 * The head of one occupation page (/perm-wages/<slug>): the code as people type it, then the job. People search the
 * code ("15-1252 soc code", "soc code 15-1252"), so it leads the title and is never cut; a long name gives way at
 * a word (`fitTitle`).
 */
import { fitTitle, type FittedTitle } from "@/lib/pageTitle";
import { socGroup } from "@/lib/socCode";

/** The code as the page prints it: the plain SOC code, with O*NET's ending only where it names a specialty. */
export function codeShown(code: string | null | undefined): string | null {
  if (!code) return null;
  const trimmed = code.trim();
  return trimmed.endsWith(".00") ? socGroup(trimmed) : trimmed || null;
}

/** `name` is null where DOL's job-title cell is unusable, so the code stands alone. */
export function occupationTitle(name: string | null, code: string | null): FittedTitle {
  const shown = codeShown(code);
  if (!shown) return fitTitle(name ?? "Occupation with no title on file", [(n) => `${n} PERM Salaries`, (n) => n]);
  if (!name) return fitTitle(shown, [(c) => `SOC Code ${c}: PERM Wages`, (c) => `SOC Code ${c}`]);
  return fitTitle(name, [
    (n) => `SOC Code ${shown}: ${n} PERM Wages`,
    (n) => `SOC Code ${shown}: ${n} Wages`,
    (n) => `SOC Code ${shown}: ${n}`,
    (n) => `SOC ${shown}: ${n}`,
  ]);
}
