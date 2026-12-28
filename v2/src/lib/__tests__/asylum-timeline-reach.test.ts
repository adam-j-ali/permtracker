/**
 * An asylum timeline is used only in totals (the Privacy Policy's "Timelines You Share"): never by itself in our search,
 * our downloads, our API or the assistant, and never on a card. Its fields and its totals may be named only in the files
 * below, so a new reader of either fails here until someone decides it may.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
/** The fields only a shared timeline has (a saved case names its own office and decision alike), the list the server is sent, and what the totals are read with. */
const NAMES =
  /\b(i589FiledOn|asylumBiometricsOn|asylumInterviewOn|asylumDecidedOn|ASYLUM_DATES|ASYLUM_FIELDS|asylumTotalsRows|exportAsylum|getAsylumFigures|parseAsylumFigures|ASYLUM_FIGURES_KEY|AsylumReported|AsylumWaitBars|useAsylumFigures|asylum_view|ASYLUM_TOTALS|asylum_posts|community_asylum_posts)\b/;
const MAY = {
  "convex/schema.ts": "stores them",
  "convex/lib/asylumTimeline.ts": "names them",
  "convex/lib/communityTimeline.ts": "checks a save",
  "convex/communityTimelines.ts": "saves, hands its author theirs, shows the review card, sends the day counts",
  "convex/caseFigures.ts": "adds a counted saved case's own day counts to the list the server is sent",
  "convex/http.ts": "the day counts' own list for the server",
  "scripts/build_reported_cases.py": "stores the totals",
  "scripts/lib_asylum_posts.py": "reads what people post of their own cases, for the totals",
  "scripts/ingest_community_posts.py": "stores it, apart from every other post's",
  "scripts/lib_reported_summary.py": "works the totals out",
  "src/lib/asylumFigures.ts": "reads the totals by the rules",
  "src/lib/db/reportedSummary.ts": "reads the totals",
  "src/components/uscis/AsylumReported.tsx": "draws the totals",
  "src/components/uscis/AsylumWaits.tsx": "draws their waits",
  "src/app/(site)/(public)/uscis-processing-times/[form]/page.tsx": "the page they're on",
  "src/app/api/step-estimates/route.ts": "hands the totals to a saved case's page",
  "src/lib/api/figureReads.ts": "sends the totals through the API, the MCP server and the assistant",
  "src/hooks/useAsylumFigures.ts": "reads them there",
  "src/components/cases/detail/AsylumStepWaits.tsx": "draws them under a saved case's asylum step",
  "src/components/community/TimelineQuestions.tsx": "asks for them",
  "src/lib/asylumTimelinePrefill.ts": "copies the ones a person ticks on their own case into the form",
} as const;

function* files(dir: string): Generator<string> {
  for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const at = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (!["node_modules", "__tests__", "_generated", ".next", "dist"].includes(e.name)) yield* files(at);
    } else if (/\.(ts|tsx|mjs|py)$/.test(e.name) && !/(^test_|\.test\.|\.stories\.)/.test(e.name)) yield relative("", at);
  }
}
const naming = ["src", "convex", "scripts", "extension", "sdk"].flatMap((d) => [...files(d)]).filter((f) => NAMES.test(readFileSync(join(ROOT, f), "utf8")));

describe("where an asylum timeline may go", () => {
  it("is named by these files and no other", () => {
    expect(naming.filter((f) => !(f in MAY)).sort()).toEqual([]);
  });

  it("lists no file that no longer names it", () => {
    expect(Object.keys(MAY).filter((f) => !naming.includes(f))).toEqual([]);
  });
});
