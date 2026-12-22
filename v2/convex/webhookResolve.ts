"use node";
/**
 * Sending a batch of signed webhooks, in Node because Convex's default runtime can neither resolve a name nor choose
 * the address it connects to. Every distinct host in the batch is resolved once; a name whose addresses include a
 * private, loopback, link-local or other reserved one is never sent to, and each send connects to the very addresses
 * that were checked (convex/lib/pinnedPost.ts), so a name that switches its answer in between reaches nothing else.
 *
 * Each send is on its own: one name failing to resolve, however it fails, is an answer about that name and never an
 * error for the batch.
 */
import { v } from "convex/values";

import { internalAction } from "./_generated/server";
import { checkedAddresses, pinnedPost, type Checked } from "./lib/pinnedPost";

const TIMEOUT_MS = 10_000;

/** What an endpoint answered, or why nothing did. */
export type SendAnswer = { statusCode: number } | { error: string };

export const sendAll = internalAction({
  args: { sends: v.array(v.object({ url: v.string(), headers: v.record(v.string(), v.string()), body: v.string() })) },
  returns: v.array(v.union(v.object({ statusCode: v.number() }), v.object({ error: v.string() }))),
  handler: async (_ctx, args): Promise<SendAnswer[]> => {
    const checks = new Map<string, Promise<Checked>>();
    const check = (host: string) => {
      const held = checks.get(host) ?? checkedAddresses(host);
      checks.set(host, held);
      return held;
    };
    const settled = await Promise.allSettled(
      args.sends.map(async (s): Promise<SendAnswer> => {
        const url = new URL(s.url);
        // Endpoints are saved as https (convex/lib/webhookSign.ts); a signed event never goes out in the clear.
        if (url.protocol !== "https:") return { error: "its address isn't https" };
        const to = await check(url.hostname);
        if (!to.ok) return { error: to.reason };
        const r = await pinnedPost({ ...s, addresses: to.addresses, timeoutMs: TIMEOUT_MS });
        if ("statusCode" in r) return r;
        return { error: r.error === "timeout" ? "didn't answer within 10 seconds" : "couldn't be reached" };
      }),
    );
    return settled.map((r) => (r.status === "fulfilled" ? r.value : { error: "couldn't be reached" }));
  },
});
