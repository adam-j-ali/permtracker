/**
 * One way to share a timeline: every entry point (a USCIS office's page, the timelines page, a processing-time page,
 * a PERM case's page, a saved case in the app, the USCIS account reader) renders the one form, ShareTimeline, which
 * saves through one call (timelineClient's saveTimeline) to one route (convex/http.ts "/timeline/save"), and the route
 * is the only caller of the one mutation (communityTimelines.save). So every share lands in one table under the same
 * automatic checks. Every link to the form (alert emails, Telegram) is built by shareTimelineHref, from the one road
 * table, and carries the road kind alone.
 *
 * Each rule is probed with a copy shaped like the one it stops, so a scan that flags nothing is known to look.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "..");

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "_generated" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|stories)\.(ts|tsx)$/.test(name) && !p.includes("__tests__")) out.push(p);
  }
  return out;
}

/** The code without its comments: a comment naming the route or the save is a pointer, not a second way in. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const SOURCES = [...files(join(ROOT, "src")), ...files(join(ROOT, "convex"))].map((p) => ({
  path: relative(ROOT, p),
  text: code(readFileSync(p, "utf8")),
}));

/** The files whose source matches `re`. */
const matching = (re: RegExp, sources = SOURCES) => sources.filter((s) => re.test(s.text)).map((s) => s.path).sort();

const RULES = {
  /** The field list is drawn by the one form's questions only (one question a screen), */
  fields: { re: /from\s+["'][^"']*TimelineFormFields["']/, only: ["src/components/community/TimelineQuestions.tsx"] },
  /** and those questions are rendered by the one form only. */
  questions: { re: /from\s+["'][^"']*TimelineQuestions["']/, only: ["src/components/community/ShareTimeline.tsx"] },
  /** The save and the removal are called by the one form only. */
  save: { re: /\b(saveTimeline|removeTimeline)\s*\(/, only: ["src/components/community/ShareTimeline.tsx", "src/components/community/timelineClient.ts"] },
  /** The browser posts to the save route from one file. */
  route: { re: /["'`]\/timeline\/save["'`]/, only: ["convex/http.ts", "src/components/community/timelineClient.ts"] },
  /** The mutation that stores a timeline has one caller, the route. */
  mutation: { re: /communityTimelines\.save\b/, only: ["convex/http.ts"] },
  /** Every link to the form is built from the road table. */
  link: { re: /green-card-timelines(\?road=|#share)/, only: [] as string[] },
} as const;

describe("one way to share a timeline", () => {
  for (const [name, rule] of Object.entries(RULES)) {
    it(`${name}: only ${rule.only.length ? rule.only.join(", ") : "the road table"}`, () => {
      expect(matching(rule.re)).toEqual([...rule.only].sort());
    });
  }

  it("each rule catches a copy shaped like the one it stops", () => {
    const probes: Record<keyof typeof RULES, string> = {
      fields: 'import { TimelineFormFields } from "@/components/community/TimelineFormFields";',
      questions: 'import { TimelineQuestions } from "./TimelineQuestions";',
      save: "const reply = await saveTimeline(k, caseNumber, form);",
      route: 'fetch(convexSiteUrl("/timeline/save"), { method: "POST" });',
      mutation: "await ctx.runMutation(internal.communityTimelines.save, {});",
      link: "url: `${SITE_URL}/green-card-timelines#share`",
    };
    for (const [name, text] of Object.entries(probes)) {
      const rule = RULES[name as keyof typeof RULES];
      expect(matching(rule.re, [{ path: "probe.ts", text: code(text) }]), name).toEqual(["probe.ts"]);
      // The same words in a comment are a pointer, not a copy.
      expect(matching(rule.re, [{ path: "note.ts", text: code(`/** ${text} */\n// ${text}`) }]), name).toEqual([]);
    }
  });

  it("every page and part that offers sharing renders the one form", () => {
    const entryPoints = [
      "src/app/(site)/(public)/green-card-timelines/page.tsx",
      "src/components/community/ShareFormDates.tsx",
      "src/app/(site)/(public)/niw-processing-time/page.tsx",
      "src/components/community/OfficeTimelines.tsx",
      "src/components/tools/CaseMilestones.tsx",
      "src/components/tools/UscisAccountReader.tsx",
      "src/components/cases/detail/CaseTimelineShare.tsx",
    ];
    const forms = matching(/<(?:Lazy)?ShareTimeline(?:OnTap)?\b/);
    for (const path of entryPoints) expect(forms, path).toContain(path);
    // The pages about one USCIS form ask through one part.
    const aboutAForm = matching(/<ShareFormDates\b/);
    for (const page of ["uscis-processing-times/[form]", "uscis-case-status/[form]", "uscis-decisions/[form]", "n400-by-field-office", "n400-by-field-office/[office]", "tps", "daca"]) {
      expect(aboutAForm, page).toContain(`src/app/(site)/(public)/${page}/page.tsx`);
    }
  });
});
