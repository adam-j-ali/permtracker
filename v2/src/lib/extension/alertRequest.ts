/**
 * The body of POST /api/extension/alerts, read before anything else runs: a length cap first, then JSON, then each
 * field's shape. Pure, so it's tested without a server. The extension builds the same three shapes
 * (extension/src/account.ts).
 */

export const ALERT_BODY_MAX = 600;

/** The alerts one row stands for, as the preference page names them (convex/emailPrefs.ts). */
export const STOP_KINDS = ["case", "uscis", "bulletin", "employer", "block", "queue"] as const;
export type StopKind = (typeof STOP_KINDS)[number];

export type AlertRequest =
  | { do: "saved"; caseId: string; enabled: boolean }
  | { do: "watch"; kind: "case" | "receipt"; number: string }
  | { do: "stop"; kind: StopKind; id: string };

export type Parsed = { ok: true; value: AlertRequest } | { ok: false; message: string };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function parseAlertRequest(text: string): Parsed {
  if (text.length === 0 || text.length > ALERT_BODY_MAX) return { ok: false, message: "Send one small JSON object." };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, message: "Send one small JSON object." };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, message: "Send one small JSON object." };
  const b = body as Record<string, unknown>;
  if (b.do === "saved") {
    if (typeof b.caseId !== "string" || !ID.test(b.caseId) || typeof b.enabled !== "boolean") {
      return { ok: false, message: "A saved case's watch needs its caseId and enabled (true or false)." };
    }
    return { ok: true, value: { do: "saved", caseId: b.caseId, enabled: b.enabled } };
  }
  if (b.do === "watch") {
    if ((b.kind !== "case" && b.kind !== "receipt") || typeof b.number !== "string" || b.number.length < 3 || b.number.length > 64) {
      return { ok: false, message: "A watch needs kind (case or receipt) and the number." };
    }
    return { ok: true, value: { do: "watch", kind: b.kind, number: b.number } };
  }
  if (b.do === "stop") {
    if (typeof b.kind !== "string" || !(STOP_KINDS as readonly string[]).includes(b.kind) || typeof b.id !== "string" || !ID.test(b.id)) {
      return { ok: false, message: "A stop needs the alert's kind and id." };
    }
    return { ok: true, value: { do: "stop", kind: b.kind as StopKind, id: b.id } };
  }
  return { ok: false, message: 'Say what to do: "saved", "watch" or "stop".' };
}
