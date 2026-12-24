import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { pageDays } from "../../../../scripts/lib_page_days.mjs";

/**
 * Google reads our lastmod only while it's true, so a page's day moves when what a reader gets changes (its words,
 * figures, links or structured data) and for nothing else. Each case is a real history in a small repository.
 */
let repo: string;
const git = (args: string[], day?: string) =>
  execFileSync("git", args, {
    cwd: repo,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
      ...(day ? { GIT_AUTHOR_DATE: `${day}T12:00:00-05:00`, GIT_COMMITTER_DATE: `${day}T12:00:00-05:00` } : {}),
    },
  }).toString();
const write = (file: string, text: string) => {
  mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  writeFileSync(path.join(repo, file), text);
};
const commit = (day: string, files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) write(file, text);
  git(["add", "-A"]);
  git(["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", day], day);
};
const dayOf = (route: string) => pageDays({ cwd: repo }).get(route)?.day;

const PAGE = "src/app/(site)/about/page.tsx";
const page = (o: { cls?: string; words?: string; href?: string; top?: string; ld?: string } = {}) => `${o.top ?? ""}
import Link from "next/link";
import { Box } from "@/components/about/Box";
const schema = { "@type": "${o.ld ?? "AboutPage"}", name: "About us" };
export default function Page() {
  return (
    <main className="${o.cls ?? "mt-4 flex"}">
      <p>${o.words ?? "DOL decided 1,616 cases in October."}</p>
      <Link href="${o.href ?? "/faq"}">Questions</Link>
      <Box />
    </main>
  );
}`;
const BOX = "src/components/about/Box.tsx";
const box = (words: string, cls = "p-2") => `export const Box = () => <aside className="${cls}">${words}</aside>;`;

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), "page-days-"));
  git(["init", "-q", "-b", "main"]);
  commit("2026-01-01", { [PAGE]: page(), [BOX]: box("Two people run this site.") });
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe("a page's day", () => {
  it.each([
    ["a class name", { [PAGE]: page({ cls: "mt-8 grid min-h-[44px]" }) }],
    ["a comment and an import", { [PAGE]: page({ top: "// What this page is for.\nimport { useId } from \"react\";" }) }],
    ["a tag put round a word and a new line", { [PAGE]: page({ words: "DOL decided\n <b>1,616</b> cases{\" \"}\n in October." }) }],
    ["a shared part's class", { [BOX]: box("Two people run this site.", "p-6 md:p-8") }],
    ["a sentence moved to the part the page draws", {
      [PAGE]: page({ words: "" }),
      [BOX]: box("Two people run this site.</aside>; export const More = () => <aside>DOL decided 1,616 cases in October."),
    }],
  ])("stays put for %s", (_, files) => {
    commit("2026-02-02", files);
    expect(dayOf("/about")).toBe("2026-01-01");
  });

  it.each([
    ["a sentence", { [PAGE]: page({ words: "DOL decided 1,616 cases in October, its fewest this year." }) }],
    ["a figure typed in the copy", { [PAGE]: page({ words: "DOL decided 1,201 cases in October." }) }],
    ["a link's address", { [PAGE]: page({ href: "/contact" }) }],
    ["its structured data", { [PAGE]: page({ ld: "FAQPage" }) }],
    ["the words of a part it draws", { [BOX]: box("Three people run this site.") }],
  ])("moves for %s", (_, files) => {
    commit("2026-02-02", files);
    commit("2026-03-03", { [PAGE]: `${files[PAGE as keyof typeof files] ?? page()}\n// tidy` });
    expect(dayOf("/about")).toBe("2026-02-02");
  });

  it("keeps the day of the change through a merge, and through a move to another folder group", () => {
    git(["checkout", "-qb", "side"]);
    commit("2026-02-02", { [PAGE]: page({ words: "DOL decided 1,201 cases in October." }) });
    git(["checkout", "-q", "main"]);
    commit("2026-02-20", { "src/app/(site)/faq/page.tsx": "export default () => <p>Ask away.</p>;" });
    git(["-c", "user.name=t", "-c", "user.email=t@example.com", "merge", "-q", "--no-ff", "-m", "merge", "side"], "2026-03-03");
    mkdirSync(path.join(repo, "src/app/(info)"), { recursive: true });
    git(["mv", "src/app/(site)/about", "src/app/(info)/about"]);
    commit("2026-04-04", {});
    expect(dayOf("/about")).toBe("2026-02-02");
    expect(dayOf("/faq")).toBe("2026-02-20");
  });

  it("isn't moved by a part ten pages carry, but by the entry that part keeps for the page", () => {
    const names = Array.from({ length: 10 }, (_, i) => `page-${i}`);
    const answers = (first: string, hint: string) =>
      `const ANSWERS = { ${names.map((n, i) => `"${n}": ["${i ? "How long does it take?" : first}"]`).join(", ")} };
       export const Answers = ({ page }) => <section><p>${hint}</p>{ANSWERS[page]}</section>;`;
    const PART = "src/components/data/Answers.tsx";
    commit("2026-02-02", {
      [PART]: answers("Who can file?", "Open a question."),
      ...Object.fromEntries(names.map((n) => [`src/app/${n}/page.tsx`, `import { Answers } from "@/components/data/Answers";\nexport default () => <Answers page="${n}" />;`])),
    });
    commit("2026-03-03", { [PART]: answers("Who can file?", "Tap a question to open its answer.") });
    commit("2026-04-04", { [PART]: answers("Who may file, and when?", "Tap a question to open its answer.") });
    expect(dayOf("/page-0")).toBe("2026-04-04");
    expect(dayOf("/page-1")).toBe("2026-02-02");
  });
});
