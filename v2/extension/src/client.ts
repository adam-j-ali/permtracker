/**
 * The popup's requests to permtracker.app, each checked field by field before anything renders it, and every link in
 * an answer held to permtracker.app, so a bad answer can't put a stranger's link in the popup.
 *
 * Signed out, a request carries what was typed and nothing else (the extension's version rides in a header) and no
 * cookies. Signed in, the account's requests carry the browser's session token as `Authorization`, never in an address.
 *
 * Written against an injected `fetch`, so it's tested without Chrome.
 */
import { API_ORIGIN } from "./api";
import { parseBlocks, type Block } from "./blocks";

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** `view`: what the site asks the popup to show for this answer (blocks.ts), drawn in place of the built-in card. */
export type Reply<T> = { ok: true; data: T; meta: Meta; view?: Block[] | null } | { ok: false; message: string; status: number };

export interface Meta {
  source: string;
  asOf: string | null;
  url: string;
}

export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const isStr = (v: unknown): v is string => typeof v === "string";
export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
export const numOrNull = (v: unknown): number | null => (isNum(v) ? v : null);
/** A link the popup may draw: permtracker.app only. */
export const ours = (v: unknown): v is string => typeof v === "string" && v.startsWith(`${API_ORIGIN}/`);

const MAX_MESSAGE = 300;
const UNREACHABLE = "Couldn't reach PERM Tracker. Check your connection and try again.";
const UNREADABLE = "PERM Tracker sent an answer this version can't read. Updating the extension should fix it.";

export function parseMeta(m: unknown): Meta | null {
  if (!isObj(m) || !isStr(m.source) || !(m.asOf === null || isStr(m.asOf)) || !ours(m.url)) return null;
  return { source: m.source, asOf: m.asOf, url: m.url };
}

/** The refusal's own sentence when it sent one, else a plain one. */
function refusal(json: unknown, status: number): string {
  const said = isObj(json) && isObj(json.error) ? json.error.message : undefined;
  if (isStr(said) && said.length > 0) return said.slice(0, MAX_MESSAGE);
  if (status === 429) return "Too many lookups at once. Try again in a minute.";
  return "PERM Tracker couldn't answer just now. Try again in a minute.";
}

/** GET a /api/extension or /v1 answer and run its data through `parse`. */
export async function getJson<T>(
  fetchImpl: Fetch,
  path: string,
  parse: (data: unknown) => T | null,
  opts: { version: string; token?: string | null } = { version: "0" },
): Promise<Reply<T>> {
  return askJson(fetchImpl, path, parse, {
    method: "GET",
    credentials: "omit",
    headers: { "X-PT-Extension": opts.version, ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
  });
}

/**
 * POST for a signed-in browser when the answer is data with its meta, like a GET's (a typed receipt's status): the
 * number rides in the body, never in an address.
 */
export async function postJson<T>(
  fetchImpl: Fetch,
  path: string,
  body: unknown,
  parse: (data: unknown) => T | null,
  opts: { version: string; token: string },
): Promise<Reply<T>> {
  return askJson(fetchImpl, path, parse, {
    method: "POST",
    credentials: "omit",
    headers: { "X-PT-Extension": opts.version, Authorization: `Bearer ${opts.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function askJson<T>(fetchImpl: Fetch, path: string, parse: (data: unknown) => T | null, init: RequestInit): Promise<Reply<T>> {
  let res: Response;
  try {
    res = await fetchImpl(`${API_ORIGIN}${path}`, init);
  } catch {
    return { ok: false, message: UNREACHABLE, status: 0 };
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) return { ok: false, message: refusal(json, res.status), status: res.status };
  const meta = isObj(json) ? parseMeta(json.meta) : null;
  const data = isObj(json) ? parse(json.data) : null;
  if (!meta || data === null) return { ok: false, message: UNREADABLE, status: res.status };
  return { ok: true, data, meta, view: isObj(json) ? parseBlocks(json.view) : null };
}

/** POST or DELETE for a signed-in browser; the answer is `{ data: { ok, message } }` or a problem document. */
export async function sendJson(
  fetchImpl: Fetch,
  path: string,
  method: "POST" | "DELETE",
  body: unknown,
  opts: { version: string; token: string },
): Promise<{ ok: boolean; message: string; status: number }> {
  const { ok, message, status } = await sendJsonData(fetchImpl, path, method, body, opts);
  return { ok, message, status };
}

/** The same, with the answer's whole `data` too (a save's timing). */
export async function sendJsonData(
  fetchImpl: Fetch,
  path: string,
  method: "POST" | "DELETE",
  body: unknown,
  opts: { version: string; token: string },
): Promise<{ ok: boolean; message: string; status: number; data?: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetchImpl(`${API_ORIGIN}${path}`, {
      method,
      credentials: "omit",
      headers: {
        "X-PT-Extension": opts.version,
        Authorization: `Bearer ${opts.token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    return { ok: false, message: UNREACHABLE, status: 0 };
  }
  if (res.status === 204) return { ok: true, message: "Done.", status: 204 };
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  const data = isObj(json) && isObj(json.data) ? json.data : null;
  if (data && typeof data.ok === "boolean" && isStr(data.message)) {
    return { ok: data.ok, message: data.message.slice(0, MAX_MESSAGE), status: res.status, data };
  }
  return { ok: false, message: refusal(json, res.status), status: res.status };
}
