/**
 * What an EB-5 investor has to invest, by the day the petition (Form I-526 or I-526E) is filed.
 *
 * INA 203(b)(5)(C) set $1,050,000, or $800,000 in a targeted employment area or an infrastructure project, for petitions
 * filed since March 15, 2022, and moves both with prices on January 1, 2027 and every fifth year after. USCIS's notice
 * gives the first move: FR Doc. 2026-26241 (published December 28, 2026; read December 24, 2026 from its public
 * inspection copy), "effective for petitions filed on or after January 1, 2027", through December 31, 2031.
 */
export const EB5_AMOUNTS = [
  { from: "2022-03-15", through: "2026-12-31", standard: 1_050_000, targeted: 800_000 },
  { from: "2027-01-01", through: "2031-12-31", standard: 1_250_000, targeted: 937_500 },
] as const;

export const EB5_NOTICE = { label: "USCIS's notice of the new amounts", href: "https://www.federalregister.gov/d/2026-26241" } as const;
