"use node";
/**
 * One POST to an address that was checked. A host name is resolved once (`checkedAddresses`), refused when any of its
 * addresses is private or reserved, and the connection is then made to those very addresses (`pinnedPost`): its
 * `lookup` hands back what was checked, so a name whose owner switches its answer after the check changes nothing.
 * The name still goes in the Host header and the TLS handshake, so the certificate is checked against it.
 *
 * Node only: Convex's default runtime has no sockets. A plain helper, no Convex function in it.
 */
import { lookup } from "node:dns/promises";
import type http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";

import { isPrivateAddress } from "./webhookSign";

export interface Address {
  address: string;
  family: number;
}
export type Checked = { ok: true; addresses: Address[] } | { ok: false; reason: string };

const resolveAll = (host: string): Promise<Address[]> => lookup(host, { all: true, verbatim: true });

/** Every address a name has, or why nothing is sent to it. */
export async function checkedAddresses(host: string, resolve: (host: string) => Promise<Address[]> = resolveAll): Promise<Checked> {
  try {
    const addresses = await resolve(host);
    if (!Array.isArray(addresses) || addresses.length === 0) return { ok: false, reason: "its host name didn't resolve" };
    if (addresses.some((a) => isPrivateAddress(a.address))) {
      return { ok: false, reason: "its host name resolves to a private address, which webhooks are never sent to" };
    }
    return { ok: true, addresses: addresses.map((a) => ({ address: a.address, family: a.family })) };
  } catch {
    return { ok: false, reason: "its host name didn't resolve" };
  }
}

/**
 * Send it, and answer with the status alone: the body is dropped unread, since an endpoint can answer with any amount,
 * and a redirect is an answer like any other, never followed. `timeoutMs` covers the whole exchange.
 */
export function pinnedPost(
  p: { url: string; headers: Record<string, string>; body: string; addresses: readonly Address[]; timeoutMs: number },
  request: typeof http.request = https.request,
): Promise<{ statusCode: number } | { error: "timeout" | "unreachable" }> {
  const pinned: LookupFunction = (_host, options, done) => {
    if (options.all) return done(null, [...p.addresses]);
    const first = p.addresses[0]!;
    done(null, first.address, first.family);
  };
  const body = Buffer.from(p.body, "utf8");
  return new Promise((settle) => {
    let timedOut = false;
    const req = request(p.url, {
      method: "POST",
      headers: { ...p.headers, "content-length": String(body.length) },
      lookup: pinned,
      // One connection per send, closed after it: a kept one could be reused for another host's delivery.
      agent: false,
    });
    const timer = setTimeout(() => {
      timedOut = true;
      req.destroy(new Error("timeout"));
    }, p.timeoutMs);
    req.on("response", (res) => {
      clearTimeout(timer);
      settle({ statusCode: res.statusCode ?? 0 });
      res.destroy();
    });
    req.on("error", () => {
      clearTimeout(timer);
      settle({ error: timedOut ? "timeout" : "unreachable" });
    });
    req.end(body);
  });
}
