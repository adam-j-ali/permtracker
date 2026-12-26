/**
 * A security event token from Google's Cross-Account Protection (developers.google.com/identity/protocols/risc, read
 * Dec 26 2026): signed news about a person's Google account, such as "all its sessions were ended". This file only
 * decides whether a token is real, ours and recent, and what it says; convex/googleSecurityEvents.ts acts on it.
 */

/** Google's signing keys, the address its discovery document gives (accounts.google.com/.well-known/risc-configuration). */
export const GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
/** The discovery document names the first; the guide's own example token carries the second. */
const ISSUERS = new Set(["https://accounts.google.com", "https://accounts.google.com/"]);
/**
 * Google's tokens carry no expiry, since they tell of something past. One older than this is refused all the same: we
 * forget which tokens we've seen after 30 days (RETENTION_DAYS in convex/retention.ts), so an old one could work twice.
 */
export const TOKEN_MAX_AGE_DAYS = 7;
/** Google's clock may run ahead of ours by this much. */
const CLOCK_SLACK_S = 300;
/** Google's tokens are about 1 KB. */
export const TOKEN_MAX_CHARS = 8_000;

const RISC = "https://schemas.openid.net/secevent/risc/event-type/";
const OAUTH = "https://schemas.openid.net/secevent/oauth/event-type/";
/** The events we ask Google for (scripts/google_security_stream.sh sends the same list; a test holds the two together). */
export type GoogleEventKind = "sessions-revoked" | "account-disabled" | "tokens-revoked" | "verification";
export const EVENTS_ASKED: ReadonlyMap<string, GoogleEventKind> = new Map([
  [`${RISC}sessions-revoked`, "sessions-revoked"],
  [`${RISC}account-disabled`, "account-disabled"],
  [`${OAUTH}tokens-revoked`, "tokens-revoked"],
  [`${RISC}verification`, "verification"],
]);

export interface GoogleEvent {
  kind: GoogleEventKind;
  /** Google's own id for the person, the one a sign-in with Google is filed under; null when the event names nobody. */
  sub: string | null;
  reason: string | null;
}

export interface SecurityNews {
  /** The token's own number: the same event sent again carries the same one. */
  jti: string;
  /** When Google wrote it, in seconds. */
  iat: number;
  /** Which of our Google clients it's for. */
  aud: string[];
  events: GoogleEvent[];
}

/** Why a token was refused. The last four are only said of a token Google really signed. */
export type Refusal = "malformed" | "unknown key" | "bad signature" | "no events" | "wrong issuer" | "wrong audience" | "too old";
export type TokenRead = { ok: true; news: SecurityNews } | { ok: false; why: Refusal };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v.length > 0 && v.length <= 255 ? v : null);

function bytes(part: string): Uint8Array<ArrayBuffer> {
  const raw = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const record = (part: string): Record<string, unknown> | null => {
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes(part)));
  return isRecord(value) ? value : null;
};

/**
 * The key a token names, or null for anything that can't be one of Google's. The algorithm is ours to say, never the
 * token's: "none" or a shared-secret one would let anybody sign. The site asks this first, so junk never reaches Convex.
 */
export function keyNamedBy(token: string): string | null {
  if (token.length > TOKEN_MAX_CHARS || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  try {
    const header = record(token.slice(0, token.indexOf(".")));
    return header?.alg === "RS256" ? text(header.kid) : null;
  } catch {
    return null;
  }
}

function eventsOf(events: Record<string, unknown>): GoogleEvent[] {
  const out: GoogleEvent[] = [];
  for (const [address, body] of Object.entries(events)) {
    // One we never asked for is taken and left alone: a refusal would only have Google send it again.
    const kind = EVENTS_ASKED.get(address);
    if (!kind) continue;
    const about = isRecord(body) ? body : {};
    const subject = isRecord(about.subject) ? about.subject : {};
    // A person by their id at Google. A subject that is a token ("oauth_token") names nobody.
    const named = subject.iss === undefined || ISSUERS.has(String(subject.iss));
    out.push({
      kind,
      sub: named ? text(subject.sub) : null,
      reason: text(about.reason),
    });
  }
  return out;
}

/** Reads a token: its signature first, then who wrote it, who it's for and when. `keyFor` finds Google's key by its id. */
export async function readSecurityToken(
  token: string,
  { ours, now, keyFor }: { ours: string[]; now: number; keyFor: (kid: string) => Promise<JsonWebKey | null> },
): Promise<TokenRead> {
  const refuse = (why: Refusal): TokenRead => ({ ok: false, why });
  const kid = keyNamedBy(token);
  if (!kid) return refuse("malformed");
  const [head, body, seal] = token.split(".") as [string, string, string];
  let claims: Record<string, unknown> | null, signature: Uint8Array<ArrayBuffer>;
  try {
    claims = record(body);
    signature = bytes(seal);
  } catch {
    return refuse("malformed");
  }
  if (!claims) return refuse("malformed");

  const jwk = await keyFor(kid);
  if (!jwk || jwk.kty !== "RSA") return refuse("unknown key");
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e }, algorithm, false, ["verify"]);
  const real = await crypto.subtle.verify(algorithm.name, key, signature, new TextEncoder().encode(`${head}.${body}`));
  if (!real) return refuse("bad signature");

  // Google signs sign-ins with these same keys, so anybody can hold a token of this kind: only an event tells of one.
  if (!isRecord(claims.events) || Object.keys(claims.events).length === 0) return refuse("no events");
  if (!ISSUERS.has(String(claims.iss))) return refuse("wrong issuer");
  const aud = (Array.isArray(claims.aud) ? claims.aud : [claims.aud]).filter((a): a is string => typeof a === "string" && ours.includes(a));
  if (aud.length === 0) return refuse("wrong audience");
  const jti = text(claims.jti);
  const iat = claims.iat;
  if (!jti || typeof iat !== "number" || !Number.isFinite(iat) || iat > now / 1000 + CLOCK_SLACK_S) return refuse("malformed");
  if (iat < now / 1000 - TOKEN_MAX_AGE_DAYS * 86_400) return refuse("too old");
  return { ok: true, news: { jti, iat, aud, events: eventsOf(claims.events) } };
}
