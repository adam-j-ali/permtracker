import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * An employer page's metadata and its body ask the database for a shared row
 * once per request, never once each.
 *
 * A browser's metadata renders beside the page body (Next streams it), so a
 * read both make was asked twice, and on a busy server both copies waited in
 * the one local read queue (src/lib/db/localReads.ts). A copy that waited past
 * its 20-second deadline failed the whole render, and the browser showed React
 * error #441 over a page it had already drawn (Sentry's "local read never
 * started" deadline errors from Page.generateMetadata, December 2026).
 *
 * React's `cache` memoises only inside a server render, so this stands in a
 * memo with the same contract for one request and counts the reads beneath it.
 * The employer with no PERM record walks the page's three lookups (the
 * published record, the live record, the other-programs record), and the body
 * returns its element without rendering it, so only these reads run.
 */

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

const other = {
  slug: "shore-crabs",
  name: "Shore Crabs LLC",
  cases: 5,
  perm: 0,
  lca: 2,
  pwd: 0,
  h2a: 0,
  h2b: 3,
  cw1: 0,
  firstFiled: "2024-03-01",
  lastChanged: null,
};

async function loadPage() {
  vi.resetModules();
  // One request's memo: the same function with the same arguments shares one answer.
  vi.doMock("react", async (orig) => {
    const real = await orig<typeof import("react")>();
    const memo = new Map<unknown, Map<string, unknown>>();
    const cache = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
      const byArgs = memo.get(fn) ?? new Map<string, unknown>();
      memo.set(fn, byArgs);
      const key = JSON.stringify(args);
      if (!byArgs.has(key)) byArgs.set(key, fn(...args));
      return byArgs.get(key) as R;
    };
    return { ...real, cache };
  });
  const resolveEntity = vi.fn().mockResolvedValue(null);
  const liveEmployerRecord = vi.fn().mockResolvedValue(null);
  const otherEmployerRecord = vi.fn().mockResolvedValue(other);
  vi.doMock("@/lib/db/entityDetail", async (orig) => ({ ...(await orig<object>()), resolveEntity }));
  vi.doMock("@/lib/db/liveEmployers", async (orig) => ({ ...(await orig<object>()), liveEmployerRecord }));
  vi.doMock("@/lib/db/otherEmployers", async (orig) => ({ ...(await orig<object>()), otherEmployerRecord }));
  const page = await import("../(site)/(public)/perm-employers/[slug]/page");
  return { page, resolveEntity, liveEmployerRecord, otherEmployerRecord };
}

afterEach(() => {
  vi.doUnmock("react");
  vi.doUnmock("@/lib/db/entityDetail");
  vi.doUnmock("@/lib/db/liveEmployers");
  vi.doUnmock("@/lib/db/otherEmployers");
});

describe("an employer page reads each shared row once per request", () => {
  // The first import of the employer page loads its whole module graph (several seconds under load).
  it("metadata and body share the published, live and other-programs lookups", { timeout: 45_000 }, async () => {
    const { page, resolveEntity, liveEmployerRecord, otherEmployerRecord } = await loadPage();

    const meta = await page.generateMetadata(params("shore-crabs"));
    await page.default(params("shore-crabs"));

    // THE CONTROL: the lookups ran, and the metadata is this employer's.
    expect(String(meta.title ?? "")).toMatch(/Shore Crabs LLC/);
    expect(resolveEntity).toHaveBeenCalledWith("employer", "shore-crabs");

    expect(resolveEntity).toHaveBeenCalledTimes(1);
    expect(liveEmployerRecord).toHaveBeenCalledTimes(1);
    expect(otherEmployerRecord).toHaveBeenCalledTimes(1);
  });
});
