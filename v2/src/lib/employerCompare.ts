/**
 * /perm-employers/compare's address: up to four employers, as `a`, `b`, `c` and `d`, each an employer page's slug.
 * The page took two (`a` and `b`) until Dec 14 2026; those links read the same now. A slug that isn't one, or one
 * already named, is left out, and the rest keep their order, so `?a=x&c=y` is the pair x and y.
 *
 * Plain module: the page, the picker and the tests read it.
 */
export const COMPARE_PATH = "/perm-employers/compare";
export const COMPARE_KEYS = ["a", "b", "c", "d"] as const;
export const COMPARE_MAX = COMPARE_KEYS.length;

const SLUG_RE = /^[a-z0-9-]{1,120}$/;

type Params = Partial<Record<string, string | string[] | undefined>>;

/** The employers an address names, in key order: valid slugs only, each once, at most COMPARE_MAX. */
export function compareSlugs(params: Params): string[] {
  const out: string[] = [];
  for (const key of COMPARE_KEYS) {
    const raw = params[key];
    const v = (Array.isArray(raw) ? raw[0] : raw)?.trim();
    if (v && SLUG_RE.test(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

/** The address for these employers, the first COMPARE_MAX of them, each once. */
export function compareHref(slugs: readonly string[]): string {
  const params = new URLSearchParams();
  [...new Set(slugs)].slice(0, COMPARE_MAX).forEach((slug, i) => params.set(COMPARE_KEYS[i]!, slug));
  const q = params.toString();
  return q ? `${COMPARE_PATH}?${q}` : COMPARE_PATH;
}
