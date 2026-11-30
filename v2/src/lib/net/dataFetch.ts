/**
 * The one way the site's pages ask a data route.
 *
 * A route behind Cloudflare's browser check (scripts/data/data_routes.json, "challenge") waits for Turnstile's
 * clearance before it's sent (./clearance.ts), and a request Cloudflare still answers with its challenge
 * (`cf-mitigated: challenge`) waits for the person to pass the check and is sent once more, never twice. Any other
 * address is a plain fetch. So a page's code asks `dataFetch` exactly as it would ask `fetch`.
 *
 * `timeoutMs` is a deadline for each send, not for the whole ask: the time a person spends on the check doesn't count
 * against it. A send past its deadline rejects with a `TimeoutError`; one called off through `signal` rejects with an
 * `AbortError`, so a caller can tell a real failure from a superseded request. No `AbortSignal.any` or
 * `AbortSignal.timeout`: Chrome 109, the last release for Windows 7 and 8.1, has neither.
 *
 * A challenged request that couldn't be cleared comes back as Cloudflare answered it, and `failureFromResponse`
 * (src/lib/fetchFailure.ts) gives it its own sentence, so a list says why it didn't load instead of going empty.
 */
import { afterChallenge, beforeCheckedRequest } from "./clearance";
import { isCheckedRequest } from "./dataRoutes";

export interface DataFetchInit extends RequestInit {
  /** A deadline for each send, in milliseconds. */
  timeoutMs?: number;
}

/** Whether Cloudflare answered with its challenge rather than the route's own answer. */
export function isChallenge(res: Response): boolean {
  // Read with care: a stand-in answer (a test's, a polyfill's) may carry no headers at all, and that's no challenge.
  return typeof res.headers?.get === "function" && res.headers.get("cf-mitigated") === "challenge";
}

function send(input: string | URL, init: RequestInit | undefined, timeoutMs?: number): Promise<Response> {
  // Asked with no options, it's asked with none: a plain fetch(url), as the callers always made it.
  if (!timeoutMs) return init ? fetch(input, init) : fetch(input);
  const caller = init?.signal ?? null;
  if (caller?.aborted) return Promise.reject(new DOMException("The request was called off.", "AbortError"));
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort(caller?.reason);
  caller?.addEventListener("abort", onAbort);
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  return fetch(input, { ...(init ?? {}), signal: controller.signal })
    .catch((error: unknown) => {
      // Older browsers reject an aborted fetch with a plain AbortError whatever the reason, so the flag, not the
      // error, says which it was.
      throw timedOut ? new DOMException("The request timed out.", "TimeoutError") : error;
    })
    .finally(() => {
      clearTimeout(timer);
      caller?.removeEventListener("abort", onAbort);
    });
}

export async function dataFetch(input: string | URL, init?: DataFetchInit): Promise<Response> {
  return liveBuild(await ask(input, init));
}

async function ask(input: string | URL, init?: DataFetchInit): Promise<Response> {
  const { timeoutMs, ...options } = init ?? {};
  const rest = init ? options : undefined;
  const checked = typeof window !== "undefined" && isCheckedRequest(input, window.location.origin);
  if (!checked) return send(input, rest, timeoutMs);
  await beforeCheckedRequest(rest?.signal);
  const first = await send(input, rest, timeoutMs);
  // A body that's a stream can't be sent twice; the data routes are GETs, so in practice every one can.
  if (!isChallenge(first) || (typeof ReadableStream !== "undefined" && rest?.body instanceof ReadableStream)) return first;
  return (await afterChallenge(rest?.signal)) ? send(input, rest, timeoutMs) : first;
}

// ---------------------------------------------------------------- the live build
// Every data answer names the build that made it (`x-pt-build`, next.config.ts headers()). A page from another build
// (a tab left open across a release) reloads into the live one before its old script reads an answer whose shape may
// have changed (Nov 30 2026: a tab from the Nov 18 build read `.length` of a list the decided feed no longer sends).
// Once per live build, so a page still behind after its reload (a cache between) is handed the answer, never looped.

/** The session key holding the live build a reload was made for. */
export const BUILD_RELOAD_KEY = "pt-build-reload";

let reloadPage: () => void = () => window.location.reload();

/** Tests watch the reload instead of making it. */
export function setReloadForTests(fn: (() => void) | null): void {
  reloadPage = fn ?? (() => window.location.reload());
}

function liveBuild(res: Response): Response | Promise<Response> {
  const mine = process.env.NEXT_DEPLOYMENT_ID || "";
  const live = typeof res.headers?.get === "function" ? res.headers.get("x-pt-build") || "" : "";
  if (!mine || !live || live === mine || typeof window === "undefined") return res;
  try {
    if (sessionStorage.getItem(BUILD_RELOAD_KEY) === live) return res;
    sessionStorage.setItem(BUILD_RELOAD_KEY, live);
  } catch {
    // No session storage (a private window, storage blocked): no way to know it reloaded once, so it doesn't.
    return res;
  }
  reloadPage();
  // The page is going: its old script never gets the answer.
  return new Promise<Response>(() => undefined);
}
