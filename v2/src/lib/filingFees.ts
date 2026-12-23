/**
 * The USCIS filing fees page's rows: every form with a filing fee on record, grouped by what a person files it for.
 * It holds no figure of its own. A form's fees are its entry in uscisFormFacts.ts, which reads the one fee record
 * (FEE_SCHEDULE, convex/lib/perm/calculators/greenCardFees.ts); the three charges with no entry there (asylum, premium
 * processing, the immigrant fee) read the same record. `filingFees.test.ts` fails on a form left out of every group.
 */
import { FEE_SCHEDULE } from "@/lib/perm";
import { FORM_PAGES } from "@/lib/uscisForms";
import { FORM_FACTS, type FeeLine } from "@/lib/uscisFormFacts";

export interface FeeRow {
  form: string;
  name: string;
  /** This site's page for the form, where it has one. */
  href: string | null;
  lines: readonly FeeLine[];
  plus: string | null;
  /** The form's own entry in USCIS's fee schedule, and the Eastern day it was read. */
  source: string;
  read: string;
}

export interface FeeGroup {
  id: string;
  title: string;
  rows: readonly FeeRow[];
}

const S = FEE_SCHEDULE;
const pageOf = (form: string) => FORM_PAGES.find((p) => p.form === form);

function rowOf(form: string): FeeRow {
  const fee = FORM_FACTS[form]?.fee;
  const page = pageOf(form);
  if (!fee || !page) throw new Error(`filingFees: no fee or page for ${form}`);
  return { form, name: page.name, href: `/uscis-processing-times/${page.slug}`, lines: fee.lines, plus: fee.plus ?? null, source: fee.source, read: fee.read };
}

/** Asylum's first fee: its other three are on the asylum clock's page. */
const ASYLUM: FeeRow = {
  form: "I-589",
  name: pageOf("I-589")!.name,
  href: "/uscis-processing-times/i-589",
  lines: [{ what: "The main applicant only", paper: S.i589Filing }],
  plus: "A yearly fee and the work permit's own fees come later.",
  source: S.source,
  read: S.asylumReadIso,
};

const PREMIUM: FeeRow = {
  form: "I-907",
  name: "Request for Premium Processing Service",
  href: "/premium-processing",
  lines: [
    { what: "With an I-140", paper: S.i907I140 },
    { what: "With an I-129", paper: S.i907I129 },
    { what: "With an I-129 for H-2B or R-1", paper: S.i907I129H2bR },
    { what: "With an I-539", paper: S.i907I539 },
    { what: "With an I-765 for OPT", paper: S.i907I765 },
  ],
  plus: "Paid on top of the form's own fee.",
  source: `${S.source}?topic_id=97333`,
  read: S.i907ReadIso,
};

export const FEE_GROUPS: readonly FeeGroup[] = [
  { id: "green-card", title: "Green card", rows: ["I-485", "I-140", "I-130", "I-360", "I-90", "I-751", "I-824", "I-407"].map(rowOf) },
  { id: "work-travel", title: "Work permit and travel", rows: ["I-765", "I-131", "I-765V", "I-102"].map(rowOf) },
  { id: "visas", title: "Work visas and status", rows: [...["I-129", "I-539", "I-129F", "I-129CW"].map(rowOf), PREMIUM] },
  { id: "citizenship", title: "Citizenship", rows: ["N-400", "N-600", "N-600K", "N-565"].map(rowOf) },
  { id: "protection", title: "Asylum, TPS and other protection", rows: [ASYLUM, ...["I-730", "I-821", "I-821D", "G-325A", "I-914", "I-918", "I-929", "I-817"].map(rowOf)] },
  { id: "waivers", title: "Waivers and appeals", rows: ["I-290B", "I-601", "I-601A", "I-212", "I-612"].map(rowOf) },
  { id: "adoption", title: "Adoption", rows: ["I-600", "I-600A", "I-800", "I-800A"].map(rowOf) },
  { id: "investors", title: "Investors", rows: ["I-526", "I-526E", "I-829", "I-956", "I-956F"].map(rowOf) },
];
