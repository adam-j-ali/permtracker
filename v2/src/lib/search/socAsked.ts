/**
 * A line that asks about one occupation code ("15-1252", "soc code 15-1252", "15-1252 wage level", "what is soc code
 * 15 1132") or a job title's code ("software engineer soc code"), taken to the page that answers it. Pure.
 */
import { titleKey } from "@/lib/socTitleKey";

export interface SocAsked {
  href: string;
  label: string;
}

/** Words that can sit beside a code without changing what's asked. */
const BESIDE = new Set(
  "soc onet o*net code codes number occupation occupational job what is whats what's the a for of meaning wage wages level levels prevailing perm salary salaries".split(" "),
);

// eslint-disable-next-line security/detect-unsafe-regex -- fixed digit counts with one optional part; the match is linear
const CODE = /(?<![\d-])(\d{2})([- ]?)(\d{4})(?:\.\d{2})?(?![\d-])/;

function codeAsked(line: string): SocAsked | null {
  const found = CODE.exec(line);
  if (!found) return null;
  const words = `${line.slice(0, found.index)} ${line.slice(found.index + found[0].length)}`.split(/[^a-z*']+/).filter(Boolean);
  // Six digits run together are a code only beside a word that says so.
  if ((!found[2] && words.length === 0) || words.some((w) => !BESIDE.has(w))) return null;
  const soc = `${found[1]}-${found[3]}`;
  return words.includes("level") || words.includes("levels")
    ? { href: `/tools/wage-levels?soc=${soc}`, label: `DOL's wage levels for SOC ${soc}` }
    : { href: `/soc-codes/${soc}`, label: `SOC ${soc}: the job, its pay and its titles` };
}

// eslint-disable-next-line security/detect-unsafe-regex -- anchored, with one lazy group between fixed words; the line is cut to 120 characters first
const TITLE_ASKED = [/^(.+?) soc code$/, /^(?:(?:what is|whats|what's) )?(?:the )?soc code (?:for|of) (?:an? )?(.+)$/];

/** The job title a line asks the code of, or null. */
export function titleAsked(line: string): string | null {
  const text = line.trim().toLowerCase().replace(/\s+/g, " ").replace(/\?$/, "");
  for (const re of TITLE_ASKED) {
    const title = re.exec(text)?.[1];
    if (title && !CODE.test(title) && !/^(?:my|a|the|what|find|your|how|why|when|where|can|do|does|should)\b/.test(title)) return title;
  }
  return null;
}

/** `titles` are the job title pages already loaded (the palette's list); without them a title opens the finder. */
export function socAsked(line: string, titles: readonly { title: string; href: string }[] = []): SocAsked | null {
  const text = line.trim().toLowerCase().slice(0, 120);
  const code = codeAsked(text);
  if (code) return code;
  const title = titleAsked(text);
  if (!title) return null;
  const page = titles.find((t) => titleKey(t.title) === titleKey(title));
  return page
    ? { href: page.href, label: `SOC code for ${page.title}` }
    : { href: `/soc-codes?q=${encodeURIComponent(title)}`, label: `SOC code for ${title}` };
}
