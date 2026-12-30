/**
 * The site's packed page cache (page-cache.cjs) over the installed Next: what it gives back is what Next's own disk read
 * gives back, for every kind of page, and refreshes, the build's own pages and the switch work the same. If a new Next
 * fails this, its entry's shape changed: read file-system-cache.js before touching the module.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeFs } from "next/dist/server/lib/node-fs-methods";
import { getRouteCacheKey } from "next/dist/server/lib/route-cache-key";

type Entry = { lastModified?: number; value: Record<string, unknown> | null; cacheControl?: unknown };
type Cache = {
  get(key: string, ctx: object): Promise<Entry | null>;
  set(key: string, data: object | null, ctx: object): Promise<void>;
  revalidateTag(tags: string, durations?: object): Promise<void>;
};

const load = createRequire(import.meta.url);
const MODULE = path.resolve(__dirname, "../../../page-cache.cjs");
const NextCache = load("next/dist/server/lib/incremental-cache/file-system-cache").default;

const TAG = "_N_T_/perm-employers/acme";
const HEADERS = { "x-next-cache-tags": TAG, "content-type": "text/html; charset=utf-8" };
const CACHE_CONTROL = { revalidate: 3600, expire: 31536000 };
const CTX = { isFallback: false, isRoutePPREnabled: false };
const ENTRIES = {
  APP_PAGE: {
    kind: "APP_PAGE", html: "<p>José’s page, 1,234 cases</p>".repeat(400), rscData: Buffer.from("0:[\"data\"]"), headers: HEADERS, status: 200,
    postponed: undefined, segmentData: new Map([["/_tree", Buffer.from("tree")], ["/perm-employers/$d$slug", Buffer.from([0, 255, 40, 181])]]),
  },
  APP_ROUTE: { kind: "APP_ROUTE", body: Buffer.from([40, 181, 47, 253, 0, 1, 2]), headers: { ...HEADERS, "content-type": "image/png" }, status: 200 },
  PAGES: { kind: "PAGES", html: "<p>old router</p>", pageData: { a: [1, null] }, headers: HEADERS, status: 404 },
};

let dist: string;
const key = (kind: string, page = "/perm-employers/acme") => getRouteCacheKey(page, { kind, sourceRoute: "/perm-employers/[slug]/page" } as never);
const files = () => fs.readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((f) => fs.statSync(path.join(dist, f)).isFile());

/** The module as a server started with the switch on or off loads it. */
function cache(packed: boolean): Cache {
  process.env.PAGE_CACHE_PACKED = packed ? "1" : "";
  delete load.cache[MODULE];
  const PageCache = load(MODULE);
  return new PageCache({ fs: nodeFs, flushToDisk: true, serverDistDir: dist, revalidatedTags: [] });
}

beforeEach(() => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), "page-cache-"));
});

afterEach(() => {
  delete process.env.PAGE_CACHE_PACKED;
  fs.rmSync(dist, { recursive: true, force: true });
});

describe("the packed page cache", () => {
  it.each(Object.entries(ENTRIES))("gives an entry of kind %s back as Next's own disk read does", async (kind, data) => {
    const k = key(kind);
    await new NextCache({ fs: nodeFs, flushToDisk: true, serverDistDir: dist, revalidatedTags: [] }).set(k, data, { ...CTX, cacheControl: CACHE_CONTROL });
    const theirs: Entry = await new NextCache({ fs: nodeFs, flushToDisk: true, serverDistDir: dist, revalidatedTags: [] }).get(k, { ...CTX, kind });
    fs.rmSync(path.join(dist, "route-cache"), { recursive: true });

    await cache(true).set(k, data, { ...CTX, cacheControl: CACHE_CONTROL });
    expect(files()).toEqual([`${k.slice(1)}.zst`]);
    const ours = await cache(true).get(k, { ...CTX, kind });
    expect(ours?.value).toEqual(theirs.value);
    expect(ours?.cacheControl).toEqual(theirs.cacheControl);
    expect(Math.abs((ours?.lastModified ?? 0) - (theirs.lastModified ?? 0))).toBeLessThan(60_000);
  });

  it("draws a page again once its tag is refreshed", async () => {
    const k = key("APP_PAGE");
    await cache(true).set(k, ENTRIES.APP_PAGE, { ...CTX, cacheControl: CACHE_CONTROL });
    const ctx = { ...CTX, kind: "APP_PAGE" };
    expect(await cache(true).get(k, ctx)).not.toBeNull();
    await new Promise((done) => setTimeout(done, 5));
    await cache(true).revalidateTag(TAG);
    expect(await cache(true).get(k, ctx)).toBeNull();
  });

  it("serves the build's own page until a newer one is packed, and never copies or changes it", async () => {
    const page = "/perm-queue";
    const owner = { kind: "APP_PAGE", sourceRoute: "/perm-queue/page" };
    const k = getRouteCacheKey(page, owner as never);
    fs.mkdirSync(path.join(dist, "app"), { recursive: true });
    fs.writeFileSync(path.join(dist, "app/perm-queue.html"), "built");
    fs.writeFileSync(path.join(dist, "app/perm-queue.rsc"), "built data");
    fs.writeFileSync(path.join(dist, "app/perm-queue.meta"), JSON.stringify({ headers: {}, routeCache: { key: k, owner, isFallback: false } }));
    const before = files().sort();
    const ctx = { ...CTX, kind: "APP_PAGE" };
    expect((await cache(true).get(k, ctx))?.value?.html).toBe("built");
    expect(files().sort()).toEqual(before);
    await cache(true).set(k, { ...ENTRIES.APP_PAGE, html: "newer" }, { ...CTX, cacheControl: CACHE_CONTROL });
    expect((await cache(true).get(k, ctx))?.value?.html).toBe("newer");
    expect(fs.readFileSync(path.join(dist, "app/perm-queue.html"), "utf8")).toBe("built");
  });

  it("counts a file it can't read as a page not kept", async () => {
    const k = key("APP_PAGE");
    await cache(true).set(k, ENTRIES.APP_PAGE, { ...CTX, cacheControl: CACHE_CONTROL });
    const file = path.join(dist, `${k}.zst`);
    const whole = fs.readFileSync(file);
    for (const bytes of [Buffer.alloc(0), whole.subarray(0, 40), Buffer.from("not packed")]) {
      fs.writeFileSync(file, bytes);
      expect(await cache(true).get(k, { ...CTX, kind: "APP_PAGE" })).toBeNull();
    }
  });

  it("can be switched either way under a running release", async () => {
    const k = key("APP_PAGE");
    const ctx = { ...CTX, kind: "APP_PAGE" };
    await cache(true).set(k, { ...ENTRIES.APP_PAGE, html: "packed" }, { ...CTX, cacheControl: CACHE_CONTROL });
    expect((await cache(false).get(k, ctx))?.value?.html).toBe("packed");
    await cache(false).set(k, { ...ENTRIES.APP_PAGE, html: "plain" }, { ...CTX, cacheControl: CACHE_CONTROL });
    expect(files().some((f) => f.endsWith(".zst"))).toBe(false);
    expect((await cache(true).get(k, ctx))?.value?.html).toBe("plain");
  });

  it("leaves fallback shells and stored reads to Next", async () => {
    await cache(true).set(key("APP_PAGE"), ENTRIES.APP_PAGE, { ...CTX, isFallback: true, cacheControl: CACHE_CONTROL });
    expect(files().some((f) => f.endsWith(".zst"))).toBe(false);
    expect(files().some((f) => f.endsWith(".html"))).toBe(true);
  });
});
