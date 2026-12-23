import { headers } from "next/headers";

import { outsideHost } from "@/lib/cameFrom";

/**
 * The outside site this request came from, by name, for the visit counts to read (src/lib/cameFrom.ts). Only for a
 * page rendered on every request: reading the headers would make a stored page render each time, and a stored one
 * would hand one visitor's site to the next.
 */
export async function CameFrom() {
  const host = outsideHost((await headers()).get("referer"));
  return host ? <span hidden data-came-from={host} /> : null;
}
