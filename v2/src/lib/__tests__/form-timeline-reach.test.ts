/**
 * A form shared on its own counts in its form's totals and shows as days from filing in its form's list (the
 * Privacy Policy's "Timelines You Share"), and goes nowhere else: never a green card figure, our search, a download, the
 * API or the assistant. Its fields and its export may be named only in the files below.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const NAMES = /\b(after(Filed|Biometrics|Rfe|Interview|PermitFiled|PermitApproved|Approved|Denied|Oath)On|after(Office|Round|Country|Petition|Status|Premium)|exportForms|toFormRow|form_record)\b/;
const MAY = [
  "convex/schema.ts",
  "convex/lib/formTimeline.ts",
  // Names the days only to give a case its own field for each: it reads no shared timeline.
  "convex/lib/otherForm.ts",
  "convex/lib/communityTimeline.ts",
  "convex/communityTimelines.ts",
  "convex/http.ts",
  "scripts/build_reported_cases.py",
  "src/components/community/FormTimelines.tsx",
  "src/components/community/ShareTimeline.tsx",
  "src/components/community/TimelineFormFields.tsx",
  "src/components/community/TimelineQuestions.tsx",
  // Asks whether a form's list of days holds an answered request, to draw that figure: it reads no shared timeline.
  "src/lib/formSteps.ts",
];

function* files(dir: string): Generator<string> {
  for (const e of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
    const at = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (!["node_modules", "__tests__", "_generated", ".next", "dist"].includes(e.name)) yield* files(at);
    } else if (/\.(ts|tsx|mjs|py)$/.test(e.name) && !/(^test_|\.test\.|\.stories\.)/.test(e.name)) yield at;
  }
}

describe("where a form shared on its own may go", () => {
  it("is named by these files and no other", () => {
    const naming = ["src", "convex", "scripts", "extension", "sdk"].flatMap((d) => [...files(d)]).filter((f) => NAMES.test(readFileSync(join(process.cwd(), f), "utf8")));
    expect(naming.sort()).toEqual([...MAY].sort());
  });

  it("has an I-751's and an N-400's approved line in the policy, word for word, printed with the switch", () => {
    const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8").replace(/" \+\s*"/g, "").replace(/\\"/g, '"').replace(/\s+/g, " ");
    expect(page).toMatch(/\{AFTER_CARD_TIMELINES_OPEN \? \( <li> <KeepWhole> \{"You can also share an I-751/);
    expect(page).toContain(
      'You can also share an I-751 or an N-400 on its own: the days it was filed, your biometrics were taken, your interview was held and it was approved or denied, for an N-400 the day of your oath, and the USCIS office that has it. Each is optional. We never ask for your name, your A-number or a receipt number. They count in totals from at least five people. If you tick "Show my timeline in the public lists", the list shows days from filing, never the dates." + (AFTER_CARD_OFFICE_OPEN ? " If you chose to show your timeline in the public lists, its row names the USCIS office only once at least five listed timelines name it."',
    );
  });
});
