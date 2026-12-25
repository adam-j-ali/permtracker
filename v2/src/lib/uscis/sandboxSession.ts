import "server-only";

import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { cookies } from "next/headers";

import { api } from "@convex/_generated/api";
import { softFail } from "@/lib/softRead";
import { MS_PER_HOUR } from "@/lib/time";

import { sandboxDemoOpen } from "./demoOpen";

/**
 * The live receipt lookup pointed at USCIS's sandbox, for one admin's browser and nobody else's.
 *
 * Three things must all hold, each time, or the lookup is the ordinary one:
 *   1. the server's setting USCIS_DEMO_OPEN is "on" (unset in production until the demo);
 *   2. this browser carries the cookie the admin's own button set, not yet two hours old;
 *   3. the session in this same request belongs to the admin, asked of Convex now, never remembered.
 *
 * The cookie only says which browser asked for the sandbox. It grants nothing: copied to another browser, or made up,
 * it fails the third check. Anything that can't be read counts as no.
 */
export const SANDBOX_COOKIE = "pt_uscis_sandbox";
export const SANDBOX_SESSION_MS = 2 * MS_PER_HOUR;

/** The cookie's value: when the session ends, as epoch milliseconds. */
export function sandboxCookieValue(now: number): string {
  return String(now + SANDBOX_SESSION_MS);
}

/** True while the cookie's end is ahead of now, and no further ahead than a session lasts. */
export function sandboxCookieCurrent(value: string | null | undefined, now: number): boolean {
  if (!value || !/^\d{13}$/.test(value)) return false;
  const left = Number(value) - now;
  return left > 0 && left <= SANDBOX_SESSION_MS;
}

/** Whether this request's own session is the admin's. A session that can't be read, or a failed question, is a no. */
export async function isAdminSession(): Promise<boolean> {
  try {
    const token = await convexAuthNextjsToken();
    if (!token) return false;
    const answer = await fetchQuery(api.users.isAdmin, {}, { token });
    return answer?.isAdmin === true;
  } catch (error) {
    return softFail("uscis.isAdminSession", false)(error);
  }
}

/** Whether this browser asked for the sandbox and its two hours aren't up. Says nothing about who it is. */
export async function browserAskedForSandbox(now: number = Date.now()): Promise<boolean> {
  const jar = await cookies();
  return sandboxCookieCurrent(jar.get(SANDBOX_COOKIE)?.value, now);
}

/** Whether this request's lookup goes to the sandbox. Cheapest check first, so a visitor's request stops at the first. */
export async function inSandboxSession(now: number = Date.now()): Promise<boolean> {
  if (!sandboxDemoOpen()) return false;
  if (!(await browserAskedForSandbox(now))) return false;
  return isAdminSession();
}
