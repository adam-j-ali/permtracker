import "server-only";

import { exec, one } from "@/lib/db/client";
import { softFail } from "@/lib/softRead";

import { sandboxDemoOpen } from "./demoOpen";
import { maskReceipt } from "./sandboxReceipts";

/**
 * The last calls this site made to USCIS's sandbox, for the admin's view (/admin/uscis-calls).
 *
 * Built from a short list of named fields, never by copying a request and removing what's secret: a header that isn't
 * on the list is never kept, the token and the app's id and secret are written as "(hidden)", and a receipt keeps its
 * letters and last two digits. No body is kept, either way. Only sandbox calls are written, and only while
 * USCIS_DEMO_OPEN is "on", so no visitor's lookup ever appears here.
 */
export const CALL_LOG_KEY = "uscis_sandbox_calls";
export const CALL_LOG_KEEP = 40;
const HIDDEN = "(hidden)";

/** Who asked: the admin's own lookup, the hand-run receipt check, or the server's daily two calls. */
export type CallSource = "lookup" | "check" | "server";

export interface UscisCall {
  /** Epoch ms. */
  at: number;
  source: CallSource;
  method: string;
  host: string;
  path: string;
  /** USCIS's answer, or null when none came. */
  status: number | null;
  ms: number;
  sent: Record<string, string>;
  received: Record<string, string>;
}

/** The path with a receipt number masked, whatever part of it holds one. The query is dropped. */
export function maskedPath(path: string): string {
  return path.split("?")[0]!.replace(/[A-Za-z]{3}(?:\*|\d){10}/g, (r) => maskReceipt(r.toUpperCase()));
}

const SENT = ["accept", "content-type", "demo_id"] as const;
const RECEIVED = ["content-type", "date"] as const;

export function describeCall(call: {
  at: number;
  source: CallSource;
  url: string;
  init: RequestInit;
  response: Response | null;
  ms: number;
}): UscisCall {
  const url = new URL(call.url);
  const headers = new Headers(call.init.headers);
  const sent: Record<string, string> = {};
  if (headers.has("authorization")) sent.authorization = `Bearer ${HIDDEN}`;
  for (const name of SENT) if (headers.has(name)) sent[name] = headers.get(name)!;
  if (url.pathname.startsWith("/oauth/")) sent["client id and secret"] = HIDDEN;
  const received: Record<string, string> = {};
  for (const name of RECEIVED) {
    const value = call.response?.headers.get(name);
    if (value) received[name] = value;
  }
  return {
    at: call.at,
    source: call.source,
    method: call.init.method ?? "GET",
    host: url.host,
    path: maskedPath(url.pathname),
    status: call.response?.status ?? null,
    ms: Math.max(0, Math.round(call.ms)),
    sent,
    received,
  };
}

/** Add one call to the end of the list and keep the newest CALL_LOG_KEEP, in one statement so two calls can't cross. */
export const APPEND_SQL = `INSERT INTO perm_docs (key, json, computed_at) VALUES (?, json_array(json(?)), ?)
  ON CONFLICT(key) DO UPDATE SET
    json = (SELECT json_group_array(json(e.value))
              FROM json_each(json_insert(perm_docs.json, '$[#]', json(?))) AS e
             WHERE e.key > json_array_length(perm_docs.json) - ${CALL_LOG_KEEP}),
    computed_at = excluded.computed_at`;

/** Keep one sandbox call. Nothing while the demo is closed; a failed write never fails the lookup. */
export async function logSandboxCall(call: UscisCall): Promise<void> {
  if (!sandboxDemoOpen()) return;
  const json = JSON.stringify(call);
  await exec(APPEND_SQL, [CALL_LOG_KEY, json, call.at, json]).catch(softFail("uscis.callLog", 0));
}

/** The calls kept, newest first. Throws when the list can't be read, so the view never says "none" for a failure. */
export async function readSandboxCalls(): Promise<UscisCall[]> {
  const row = await one<{ json: string }>(`SELECT json FROM perm_docs WHERE key = ?`, [CALL_LOG_KEY]);
  if (!row) return [];
  return (JSON.parse(row.json) as UscisCall[]).sort((a, b) => b.at - a.at);
}
