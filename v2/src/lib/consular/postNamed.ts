/** Which consulate a typed line names, for the search boxes, the assistant and the Telegram bot's questions. Pure. */
import { OTHER_SPELLINGS, POST_COUNTRY } from "./postCountries";
import { WORK_POST_COUNTRY } from "./waitPosts";

/** Every consulate with a page, by the words a line names it with, the longest first ("new delhi" before "delhi"). */
const NAMES: readonly { page: string; text: string }[] = [
  ...[...Object.keys(POST_COUNTRY), ...Object.keys(WORK_POST_COUNTRY)].map((page) => [page, page] as const),
  ...OTHER_SPELLINGS,
  ["delhi", "new-delhi"] as const,
]
  .map(([said, page]) => ({ page, text: ` ${said.replaceAll("-", " ")} ` }))
  .sort((a, b) => b.text.length - a.text.length);

/** The page address of the consulate a line names (the line as normalizeText leaves it), or null. */
export function postNamed(line: string): string | null {
  const text = ` ${line} `;
  return NAMES.find((n) => text.includes(n.text))?.page ?? null;
}
