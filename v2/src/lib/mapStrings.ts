/** How deep an event is walked. Sentry and PostHog both send only a few levels, so nothing that leaves is deeper. */
const DEPTH = 16;

const NONE: ReadonlySet<string> = new Set();

/**
 * Every string inside `event`, at any depth, passed through `change`, in place and returned; an object seen twice is
 * walked once. An object that says itself how it's sent (`toJSON`, as the browser's own timing entries do, page address
 * included) is replaced by that form first, so what's walked is what goes. Fields named in `keep` are left alone.
 */
export function mapStrings<E>(event: E, change: (text: string) => string, keep: ReadonlySet<string> = NONE): E {
  const seen = new WeakSet<object>();
  const walk = (value: unknown, depth: number): unknown => {
    if (typeof value === "string") return change(value);
    if (!value || typeof value !== "object" || depth > DEPTH || seen.has(value) || value instanceof Date) return value;
    seen.add(value);
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const next = walk(value[i], depth + 1);
        if (next !== value[i]) value[i] = next;
      }
      return value;
    }
    const bag = value as Record<string, unknown>;
    if (typeof bag.toJSON === "function") return walk(bag.toJSON(), depth + 1);
    for (const k of Object.keys(bag)) {
      if (keep.has(k)) continue;
      const next = walk(bag[k], depth + 1);
      if (next !== bag[k]) bag[k] = next;
    }
    return value;
  };
  return walk(event, 0) as E;
}
