/**
 * The income a sponsor's Form I-864 (affidavit of support) must show: 125% of HHS's poverty guideline for the
 * sponsor's household size, or 100% for a sponsor on active duty in the US armed forces petitioning for a spouse or
 * child (INA 213A(f)(1)(E) and (f)(3)). Alaska and Hawaii have their own guidelines.
 *
 * From USCIS's Form I-864P, "effective beginning Mar. 1, 2026" (last reviewed 02/27/2026), checked against HHS's own
 * 2026 poverty guidelines; both read Dec 14 2026. The I-864P page also carries an unlabelled table that matches HHS's
 * 2023 guidelines; the region-labelled tables below are the ones HHS publishes for 2026.
 */

export type AffidavitRegion = 'contiguous' | 'alaska' | 'hawaii';

interface GuidelineTable {
  /** Household sizes 2 to 8, each [100%, 125%]. */
  readonly sizes: readonly (readonly [number, number])[];
  /** Each person past 8, [100%, 125%]. */
  readonly perPerson: readonly [number, number];
}

const TABLES: Readonly<Record<AffidavitRegion, GuidelineTable>> = {
  contiguous: {
    sizes: [[21640, 27050], [27320, 34150], [33000, 41250], [38680, 48350], [44360, 55450], [50040, 62550], [55720, 69650]],
    perPerson: [5680, 7100],
  },
  alaska: {
    sizes: [[27050, 33813], [34150, 42688], [41250, 51563], [48350, 60438], [55450, 69313], [62550, 78188], [69650, 87063]],
    perPerson: [7100, 8875],
  },
  hawaii: {
    sizes: [[24890, 31113], [31420, 39275], [37950, 47438], [44480, 55600], [51010, 63763], [57540, 71925], [64070, 80088]],
    perPerson: [6530, 8163],
  },
};

export const AFFIDAVIT_GUIDELINES = {
  effective: '2026-03-01',
  read: '2026-12-14',
  source: { name: 'Form I-864P, HHS Poverty Guidelines for Affidavit of Support', href: 'https://www.uscis.gov/i-864p' },
  check: { name: 'HHS poverty guidelines', href: 'https://aspe.hhs.gov/topics/poverty-economic-mobility/poverty-guidelines' },
} as const;

export interface AffidavitInput {
  /** The sponsor's household: the sponsor, the immigrants sponsored, and the people the form counts. At least 2. */
  householdSize: number;
  region: AffidavitRegion;
  /** On active duty in the US armed forces and petitioning for a spouse or child. */
  activeDuty: boolean;
}

export interface AffidavitMinimum {
  /** The yearly household income the form must show, in dollars. */
  minimum: number;
  percent: 100 | 125;
}

export function affidavitMinimum(input: AffidavitInput): AffidavitMinimum {
  const table = TABLES[input.region];
  const column = input.activeDuty ? 0 : 1;
  // The sponsor and at least one immigrant: the guideline's table starts at 2.
  const size = Math.max(2, Math.floor(input.householdSize));
  const last = table.sizes[table.sizes.length - 1]!;
  const minimum = size <= 8 ? table.sizes[size - 2]![column] : last[column] + (size - 8) * table.perPerson[column];
  return { minimum, percent: input.activeDuty ? 100 : 125 };
}
