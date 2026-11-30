/**
 * Titles for the industry pages (/perm-industries/<code>).
 */

/**
 * A Census industry title without its parenthetical: "(except Physicians)" and
 * our own "(group 518)" note stay on the page, and the NAICS code that sits
 * beside this name in a title already tells two such industries apart.
 */
export function industryName(label: string): string {
  return label.replace(/\s*\([^)]*\)/g, "").trim() || label;
}

/**
 * The name a title holds: the industry's, or "PERM Filings" for a code the Census Bureau never listed (its label is
 * then "NAICS <code>", and the code would read twice).
 */
export function industryTitleName(label: string, code: string): string {
  const name = industryName(label);
  return name === `NAICS ${code}` ? "PERM Filings" : name;
}

/**
 * The form of an industry title around its name, for `fitTitle` (lib/pageTitle.ts): "NAICS Code <code>: <industry>",
 * the way people search these pages (Search Console, three months to Nov 30 2026: "naics code 541710",
 * "naics code 722110"). The code is the key term the fitter never cuts; the brand template adds "PERM Tracker" when
 * it fits.
 */
export function industryFrames(code: string): Array<(name: string) => string> {
  return [(n) => `NAICS Code ${code}: ${n}`];
}

/** The whole title, uncut, for a share card. */
export function industryTitle(label: string, code: string): string {
  return industryFrames(code)[0]!(industryTitleName(label, code));
}
