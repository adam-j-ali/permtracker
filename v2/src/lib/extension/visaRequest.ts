import { VISA_PAGE_NOTES, type VisaPageNote } from "@convex/lib/visaLooks";

/**
 * The body of POST /api/extension/visa, read before anything else runs: a length cap, then JSON, then each field. Any
 * field outside the list refuses the whole request, so nothing the extension had no right to send (a passport number,
 * a name) is read, saved or logged. Convex checks every value again (convex/lib/visaLooks.ts `lookRefusal`).
 */
export const VISA_BODY_MAX = 1_000;

export type VisaRequest =
  | { do: "consent"; version: string }
  | { do: "off"; deleteSaved: boolean }
  | { do: "note"; what: VisaPageNote }
  | { do: "save"; status: string; kind?: "iv" | "niv"; statedOn?: string; createdOn?: string; caseNumber?: string; caseId?: string };

const FIELDS = {
  consent: { version: 20 },
  save: { status: 40, kind: 3, statedOn: 10, createdOn: 10, caseNumber: 13, caseId: 64 },
} as const;

/** The body's fields when each is a string within its length and none is outside the list, else null. */
function strings(b: Record<string, unknown>, allowed: Readonly<Record<string, number>>): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(b)) {
    if (k === "do") continue;
    const max = Object.hasOwn(allowed, k) ? allowed[k] : undefined;
    if (max === undefined || typeof v !== "string" || v.length === 0 || v.length > max) return null;
    out[k] = v;
  }
  return out;
}

/** The parsed request, or null: the refusal never says which field, since what arrived may be a person's detail. */
export function parseVisaRequest(text: string): VisaRequest | null {
  if (text.length === 0 || text.length > VISA_BODY_MAX) return null;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.do === "off") return typeof b.deleteSaved === "boolean" && Object.keys(b).length === 2 ? { do: "off", deleteSaved: b.deleteSaved } : null;
  if (b.do === "note") {
    const what = VISA_PAGE_NOTES.find((n) => n === b.what);
    return what && Object.keys(b).length === 2 ? { do: "note", what } : null;
  }
  if (b.do === "consent") {
    const f = strings(b, FIELDS.consent);
    return f?.version ? { do: "consent", version: f.version } : null;
  }
  if (b.do === "save") {
    const f = strings(b, FIELDS.save);
    if (!f?.status) return null;
    const { kind, ...rest } = f;
    if (kind !== undefined && kind !== "iv" && kind !== "niv") return null;
    return { do: "save", ...rest, status: f.status, ...(kind ? { kind } : {}) };
  }
  return null;
}
