/**
 * Numbers a person saved in the popup, each with an optional nickname. Kept in this browser's extension storage only:
 * nothing here is sent anywhere, and signing in or out leaves the list alone.
 */
export const SAVED_KEY = "pt-saved-numbers";
export const SAVED_LIMIT = 50;
export const NICKNAME_LIMIT = 40;

export interface SavedNumber {
  number: string;
  nickname: string;
}

export interface SavedStore {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export async function readSaved(store: SavedStore): Promise<SavedNumber[]> {
  const raw = (await store.get(SAVED_KEY).catch((): Record<string, unknown> => ({})))[SAVED_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is SavedNumber => !!s && typeof s.number === "string" && typeof s.nickname === "string");
}

async function write(store: SavedStore, list: SavedNumber[]): Promise<SavedNumber[]> {
  await store.set({ [SAVED_KEY]: list });
  return list;
}

/** Save a number, newest first. Saving it again keeps one row and takes the new nickname. */
export async function saveNumber(store: SavedStore, number: string, nickname: string): Promise<SavedNumber[]> {
  const rest = (await readSaved(store)).filter((s) => s.number !== number);
  return write(store, [{ number, nickname: nickname.replace(/\s+/g, " ").trim().slice(0, NICKNAME_LIMIT) }, ...rest].slice(0, SAVED_LIMIT));
}

export async function removeNumber(store: SavedStore, number: string): Promise<SavedNumber[]> {
  return write(store, (await readSaved(store)).filter((s) => s.number !== number));
}
