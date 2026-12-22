/**
 * The emails speak in the site's voice: sentence case, no emoji, nothing
 * shouting. Until Oct 11 2026 the daily deadline email went out as
 * "1 PERM deadline need your attention" with a "⚠️ THIS WEEK (1)" bar, and the
 * buttons read "VIEW CASE", "Create Your First Case" and "View All Cases".
 *
 * Small tracked labels (the alert stamps' "Was" / "Now", field labels) keep
 * their capitals: they are the email form of the site's mono labels. Buttons,
 * banners and section bars never do.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { possessivesIn } from "../../../test-utils/possessive-on-value";
import { ALL_DEADLINE_TYPES, RENEWAL_DEADLINE_TYPES, WORK_VISA_DEADLINE_TYPES } from "@convex/lib/perm/deadlines";
import { NOT_EMAILED } from "@convex/lib/perm/deadlines/extractActiveDeadlines";
import { deadlineTitle, formatDeadlineType, generateNotificationMessage } from "@convex/lib/notificationHelpers";
import { formatDeadlineType as digestDeadlineName } from "@convex/lib/digestHelpers";

const ROOT = process.cwd();
const EMAILS = join(ROOT, "src/emails");
const files = [
  ...readdirSync(EMAILS).filter((f) => f.endsWith(".tsx")).map((f) => join(EMAILS, f)),
  ...readdirSync(join(EMAILS, "components")).filter((f) => /\.tsx?$/.test(f)).map((f) => join(EMAILS, "components", f)),
];
// Pictographs and symbols, written raw or as numeric entities (&#128075; is 👋, &#9888; is ⚠).
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]|&#(?:9[7-9]\d\d|1[0-2]\d{3}|12[89]\d{3}|1[3-9]\d{4});/u;

describe("email voice", () => {
  it("reads every template", () => {
    expect(files.length).toBeGreaterThan(25);
  });

  it("carries no emoji in any template", () => {
    const hits = files.flatMap((f) =>
      readFileSync(f, "utf8").split("\n").flatMap((ln, i) =>
        EMOJI.test(ln) && !/^\s*(\/\/|\*|\/\*)/.test(ln) ? [`${f.slice(ROOT.length + 1)}:${i + 1}: ${ln.trim()}`] : [],
      ),
    );
    expect(hits).toEqual([]);
  });

  it("never capitalises a button, banner or section bar", () => {
    const hits: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/\n {2}(\w+): \{([^}]*)\}/g)) {
        const [, key, body] = m;
        if (/button|cta|banner|header(text)?$/i.test(key!) && /textTransform:\s*["']uppercase/.test(body!)) {
          hits.push(`${f.slice(ROOT.length + 1)}: ${key}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("never exclaims (\"Welcome!\", \"Good Morning, Jordan!\", \"Test Email Successful!\" until Oct 11 2026)", () => {
    // A word followed by "!" and then the end of the line, a tag or a quote is
    // copy; "!=" and "!x" are code.
    const hits = files.flatMap((f) =>
      readFileSync(f, "utf8").split("\n").flatMap((ln, i) =>
        /[A-Za-z0-9]!(\s*$|\s*<|["'`])/.test(ln) && !/^\s*(\/\/|\*|\/\*)/.test(ln)
          ? [`${f.slice(ROOT.length + 1)}:${i + 1}: ${ln.trim()}`]
          : [],
      ),
    );
    expect(hits).toEqual([]);
  });

  it("builds no possessive on a name it prints (\"Confirm your claim on SMITH LAW PLLC's page\" until Nov 23 2026)", () => {
    // DOL prints employer and firm names in capitals and with their own endings, so the templates say "the PERM
    // cases at", "the page for" and "the profile for" instead. Each value allowed here is never a printed name.
    const notAName: Record<string, string[]> = {
      "src/emails/CaseAlertConfirm.tsx": ["${nounWithArticle}"], // "this case" or "this wage request"
    };
    const hits = files
      .flatMap((f) => possessivesIn(f.slice(ROOT.length + 1), readFileSync(f, "utf8")))
      .filter((h) => !notAName[h.file]?.includes(h.value))
      .map((h) => `${h.file}:${h.line}: ${h.value}`);
    expect(hits).toEqual([]);
  });

  it("puts no emoji in a subject the backend sets", () => {
    const convex = join(ROOT, "convex");
    const hits = readdirSync(convex)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .flatMap((f) =>
        readFileSync(join(convex, f), "utf8").split("\n").flatMap((ln, i) =>
          /subject\s*[:=]/.test(ln) && EMOJI.test(ln) ? [`convex/${f}:${i + 1}`] : [],
        ),
      );
    expect(hits).toEqual([]);
  });

  it("names every deadline a reminder or the weekly summary prints in sentence case, a form or program name as written", () => {
    // The words come from the backend (DEADLINE_LABELS, the reminder phrases), so the templates' own checks above
    // never read them: a green card case's deadlines (its work permit and travel document's too) and an H-1B or H-2
    // case's, in the reminder's title, its message, its row and the weekly summary's row.
    const KEPT_CAPITAL = /^(DOL('s)?|PWD|ETA|RFI|RFE|BALCA|LCA|CFR|Sunday|[A-Z]+-\d+[A-Z]?)$/;
    const hits: string[] = [];
    // A deadline no reminder emails (NOT_EMAILED: USCIS's premium day) is never printed in one.
    const emailed = [...ALL_DEADLINE_TYPES, ...RENEWAL_DEADLINE_TYPES, ...WORK_VISA_DEADLINE_TYPES].filter(
      (t) => !(NOT_EMAILED as ReadonlySet<string>).has(t),
    );
    for (const type of emailed) {
      const lines = [
        formatDeadlineType(type),
        digestDeadlineName(type),
        deadlineTitle(type, 7),
        deadlineTitle(type, -1),
        generateNotificationMessage("deadline_reminder", { deadlineType: type, daysUntilDeadline: 7, deadlineDate: "2027-01-16", caseLabel: "a case" }),
      ];
      for (const line of lines) {
        const sentences = line.split(/(?<=[.:]) (?=[A-Z])/).map((s) => s.replace(/[.,()]/g, "").split(" "));
        const first = sentences[0]?.[0];
        const shouts = sentences.flatMap((s) => s.slice(1)).filter((w) => /^[A-Z]/.test(w) && !KEPT_CAPITAL.test(w) && !/^(January|February|March|April|May|June|July|August|September|October|November|December)$/.test(w));
        const loose = /\b[HI]\d|\bH-?1-B\b/.test(line);
        if (!/^[A-Z]/.test(first ?? "") || shouts.length > 0 || loose || /[!\u2014]/.test(line) || line.startsWith("Deadline") || line.startsWith("The deadline")) {
          hits.push(`${type}: ${line}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
