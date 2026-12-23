import { keylessGet, keylessOptions } from "@/lib/api/keyless";
import { readNamed } from "@/lib/extension/server";
import type { NamedKind } from "@/lib/namedLookups";

export const dynamic = "force-dynamic";

const KINDS: readonly NamedKind[] = ["office", "consulate", "wages", "premium"];
/** The longest of the four: a job title and DOL's name for an area (convex/lib/telegramLookup.ts lookupWordsMax). */
const WORDS_MAX = 120;

/**
 * GET /api/extension/figures?kind=office&q=Hartford: the figures the Telegram bot gives for the same words, from the one
 * reader (src/lib/namedLookups.ts): a USCIS office or a form's posted time, a consulate, a job's four wage levels, a
 * premium clock. No key, under the extension's shared limits.
 */
export const GET = keylessGet(
  "extension",
  (url) => {
    const kind = KINDS.find((k) => k === url.searchParams.get("kind"));
    const q = (url.searchParams.get("q") ?? "").replace(/\s+/g, " ").trim();
    return kind && q && q.length <= WORDS_MAX
      ? { ok: true, value: { kind, q } }
      : { ok: false, message: "Send ?kind= (office, consulate, wages or premium) and ?q= with the words, such as Hartford." };
  },
  ({ kind, q }) => readNamed(kind, q),
);

export const OPTIONS = keylessOptions;
