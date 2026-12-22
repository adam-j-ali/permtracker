/**
 * An LCA that can't carry an H-1B petition (denied, or withdrawn before or after its certification): what that means
 * and what can come next, in the words its lookup and an H-1B case both use.
 *
 * Read from the rules on Tuesday, December 22 2026 (Cornell's copy of 20 CFR):
 *  - 655.740(a)(3): "The employer may immediately submit a corrected application to ETA. A 'resubmitted' or 'corrected'
 *    labor condition application shall be treated as a new application by ETA", and 655.740(a)(1): the Certifying Officer
 *    decides "within 7 working days of the date the application is received".
 *  - 655.750(b)(1): an employer "may withdraw such labor condition application at any time before the expiration of the
 *    validity period", and (b)(3): it keeps to the wage and working conditions "even if such application is withdrawn,
 *    at any time H-1B nonimmigrants are employed pursuant to the application, unless the application is superseded".
 *
 * An LCA can't be matched to its petition from the outside: a USCIS receipt never says which LCA is behind it, so the
 * two are joined only on a case that holds both numbers.
 */
import { lcaOutcome } from "./lcaBoard";

export interface LcaClosed {
  title: string;
  meaning: string;
  next: string;
}

export function lcaClosed(status: string | null | undefined): LcaClosed | null {
  const s = (status ?? "").trim().toUpperCase();
  const outcome = lcaOutcome(s);
  if (outcome === "denied") {
    return {
      title: "DOL denied this LCA",
      meaning: "DOL found a problem with the form, so it can't support an H-1B, H-1B1 or E-3.",
      next: "The employer can send a corrected LCA right away. It counts as a new one, with a new number, and DOL's rule gives it seven working days to decide. Ask the employer or its lawyer for the new number.",
    };
  }
  if (outcome === "withdrawn" && s.startsWith("CERTIFIED")) {
    return {
      title: "The employer withdrew this LCA after DOL certified it",
      meaning: "A new petition needs another certified LCA. While anyone still works on a visa under this one, the employer keeps its wage and working conditions, unless a newer LCA has replaced it.",
      next: "If your petition or your job rests on this LCA, ask the employer whether a newer one replaced it.",
    };
  }
  if (outcome === "withdrawn") {
    return {
      title: "The employer withdrew this LCA",
      meaning: "DOL's record doesn't say why. A withdrawal isn't a denial, and nothing in it counts against the worker.",
      next: "If the job is still on, the employer needs a certified LCA before the visa can go ahead. Ask for the new one's number.",
    };
  }
  return null;
}
