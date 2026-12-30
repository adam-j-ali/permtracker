/**
 * A stored document parsed once a process instead of once a page build.
 *
 * The page still reads the row every time, and an answer is kept only for the very text it came from, so a new
 * document is parsed the first time it's read: nothing can show an old figure and nothing needs clearing. It's for the
 * few big ones a page reads (hundreds of KB to 2 MB, 1 to 7 ms each, against 0.1 ms to compare the text). Every
 * reader gets the same object, so one may only be named here when no caller changes what it's given.
 */
const kept = new Map<string, { json: string; value: unknown }>();

export function parsedOnce<T>(key: string, json: string, parse: (json: string) => T): T {
  const held = kept.get(key);
  if (held && held.json === json) return held.value as T;
  const value = parse(json);
  // A refused document (null) is asked again: a reader's guard can depend on more than the text.
  if (value === null) kept.delete(key);
  else kept.set(key, { json, value });
  return value;
}
