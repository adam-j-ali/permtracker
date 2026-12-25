/**
 * Whether an employer's name is on one of DOL's debarment lists (PERM, H-1B, H-2A, H-2B), for the "is my company
 * suspended?" check, which holds the rows in the page. The match is the one the employer pages make in the database
 * (src/lib/db/debarments.ts debarmentsForSlug), so the two can't answer differently.
 */
import { shortDate } from "@convex/lib/months";

/** The last day of a debarment DOL marks "Permanent" (scripts/ingest_debarments.py PERMANENT): never printed as a day. */
const PERMANENT = "9999-12-31";
export const isPermanent = (end: string): boolean => end === PERMANENT;

const said = (iso: string) => shortDate(iso) ?? iso;

/** A debarment's days in words. A permanent one says so, with its start day when DOL gives one. */
export function debarredDays(from: string, to: string): string {
  if (isPermanent(to)) return from ? `permanent, from ${said(from)}` : "permanent, no start day given";
  return `${said(from)} to ${said(to)}`;
}

export type DebarredProgram = "perm" | "h1b" | "h2a" | "h2b";
const PROGRAM_SHORT: Record<DebarredProgram, string> = { perm: "PERM", h1b: "H-1B", h2a: "H-2A", h2b: "H-2B" };

const PROGRAM_ORDER: readonly DebarredProgram[] = ["perm", "h1b", "h2a", "h2b"];

/**
 * What a debarment under each program stops, in the words after "barred from". They differ: a PERM one covers PERM
 * alone (20 CFR 656.31(f)), an H-1B one stops USCIS approving the employer's work visa and green card petitions
 * (20 CFR 655.810(d)), an H-2A one covers that program (20 CFR 655.182(a)), and an H-2B one stops every labor
 * certification application and every LCA (20 CFR 655.73(i)).
 */
const DEBARRED_FROM: Record<DebarredProgram, string> = {
  perm: "filing PERM applications",
  h1b: "having work visa and green card petitions approved",
  h2a: "the H-2A program",
  h2b: "filing any labor certification application or LCA, PERM included",
};

/** What debarments under these programs stop, joined; a PERM one adds nothing beside an H-2B one. */
export function debarredFrom(programs: readonly DebarredProgram[]): string {
  const each = PROGRAM_ORDER.filter((p) => programs.includes(p) && !(p === "perm" && programs.includes("h2b"))).map((p) => DEBARRED_FROM[p]);
  return each.length > 1 ? `${each.slice(0, -1).join(", ")} and ${each.at(-1)}` : (each[0] ?? "");
}

/** One row in force or still to start; a period that has ended isn't sent to the page. */
export interface DebarredRow {
  program: DebarredProgram;
  entity: string;
  slug: string;
  from: string;
  to: string;
}

export interface DebarredLists {
  /** The day we last read the lists. */
  asOf: string;
  /** The day DOL last modified its PERM, H-2A and H-2B document, and the day its H-1B list is effective; null unprinted. */
  pdfDate: string | null;
  h1bEffective: string | null;
  rows: DebarredRow[];
}

/** The part of a slug the lists are matched on, or null when it's too short to tell two companies apart. */
export function debarmentStem(slug: string): string | null {
  const stem = slug.replace(/-(llc|inc|corp|corporation|co|ltd|lp|llp|pc|pllc)$/i, "");
  return stem.length < 8 ? null : stem;
}

export interface DebarredAnswer {
  listed: boolean;
  /** One line for each program whose list has a matching name, then one for the programs whose lists don't. */
  lines: string[];
  /** Whose lists, and the day of each; null when the lists weren't searched. */
  source: string | null;
}

/**
 * What DOL's four debarment lists say about one employer, program by program. A name that isn't on them is "not named",
 * never "not suspended": a bar under another name, or a suspension DOL announces another way, isn't on these lists. A
 * name too short to match, or lists that couldn't be read, says that, so silence is never taken for a clear answer.
 */
export function debarredAnswer(picked: { slug: string; name: string }, lists: DebarredLists | null, today: string): DebarredAnswer {
  if (!lists) return { listed: false, lines: ["DOL's debarment lists couldn't be read just now, so this doesn't say whether they name it."], source: null };
  const stem = debarmentStem(picked.slug);
  if (!stem) return { listed: false, lines: ["This name is too short to match safely against DOL's debarment lists, so look for it on them yourself."], source: null };
  const day = (iso: string) => shortDate(iso) ?? iso;
  const found = lists.rows.filter((r) => (r.slug.startsWith(stem) || r.slug === picked.slug) && r.to >= today);
  const lines = PROGRAM_ORDER.flatMap((program) => {
    const bars = found.filter((r) => r.program === program);
    if (!bars.length) return [];
    const each = bars.map((r) =>
      isPermanent(r.to)
        ? `${r.entity}, barred permanently${r.from ? `, from ${day(r.from)}` : ""}`
        : `${r.entity}, barred ${r.from > today ? "starting " : ""}${debarredDays(r.from, r.to)}`,
    );
    return [`${PROGRAM_SHORT[program]}: DOL's debarment list names ${each.join("; and ")}. Check that it's the same company.`];
  });
  // An H-2B bar reaches the other lists' programs, so "the PERM list doesn't name it" can't stand alone beside one.
  if (found.some((r) => r.program === "h2b" && r.from <= today)) {
    lines.push("While an H-2B debarment lasts, the employer can't file any labor certification application or LCA with DOL, PERM included.");
  }
  const quiet = PROGRAM_ORDER.filter((program) => !found.some((r) => r.program === program)).map((program) => PROGRAM_SHORT[program]);
  if (quiet.length) {
    const names = quiet.length > 1 ? `${quiet.slice(0, -1).join(", ")} and ${quiet.at(-1)}` : quiet[0];
    lines.push(`${names}: ${quiet.length > 1 ? "DOL's debarment lists don't" : "DOL's debarment list doesn't"} name it.`);
  }
  const oflc = `DOL's PERM, H-2A and H-2B lists${lists.pdfDate ? `, last modified ${day(lists.pdfDate)}` : ""}`;
  const whd = `its H-1B list${lists.h1bEffective ? `, effective ${day(lists.h1bEffective)}` : ""}`;
  return {
    listed: found.length > 0,
    lines,
    source: `${oflc}, and ${whd}. We read them ${day(lists.asOf)}. A suspension that isn't a debarment isn't on them.`,
  };
}
