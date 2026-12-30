/**
 * The site's packed page cache (page-cache.cjs) over the installed Next: what it gives back is what Next's own disk read
 * gives back, for every kind of page, and refreshes, the build's own pages and the switch work the same. If a new Next
 * fails this, its entry's shape changed: read file-system-cache.js before touching the module.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

type Release = { copy?: string; build?: number; env?: Record<string, string> };

let root: string;
let kept: string;
const distOf = (build: number) => path.join(root, `release-${build}`, ".next/server");
const key = (kind: string, page = "/perm-employers/acme") => getRouteCacheKey(page, { kind, sourceRoute: "/perm-employers/[slug]/page" } as never);
const files = (dir: string) =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => fs.statSync(path.join(dir, f)).isFile()) : [];

/** The module as a copy of one release loads it; `copy: ""` is a server without the shared folder. */
function cache({ copy = "blue", build = 1, env = {} }: Release = {}): Cache {
  const dist = distOf(build);
  fs.mkdirSync(dist, { recursive: true });
  // The same for every release, as Next writes it once a site names its releases itself.
  fs.writeFileSync(path.join(dist, "../BUILD_ID"), "build-of-every-release");
  fs.utimesSync(path.join(dist, "../BUILD_ID"), build * 1000, build * 1000);
  fs.writeFileSync(path.join(dist, "../required-server-files.json"), JSON.stringify({ config: { deploymentId: `release-${build}` } }));
  for (const [name, value] of Object.entries({ PAGE_CACHE_DIR: copy && kept, PAGE_CACHE_COPY: copy, WITHHELD_FIRMS: "a", ...env })) vi.stubEnv(name, value);
  delete load.cache[MODULE];
  const PageCache = load(MODULE);
  return new PageCache({ fs: nodeFs, flushToDisk: true, serverDistDir: dist, revalidatedTags: [] });
}

const save = (from: Cache, data: object | null = ENTRIES.APP_PAGE, k = key("APP_PAGE")) => from.set(k, data, { ...CTX, cacheControl: CACHE_CONTROL });
const read = (from: Cache, k = key("APP_PAGE")) => from.get(k, { ...CTX, kind: "APP_PAGE" });
const soon = () => new Promise((done) => setTimeout(done, 5));
const isOld = (page: Entry | null) => page!.lastModified! + CACHE_CONTROL.revalidate * 1000 < performance.timeOrigin + performance.now();
/** What a restart loses: the pages in memory and Next's own list of refreshes. */
const restart = () => {
  load("next/dist/server/lib/incremental-cache/tags-manifest.external").tagsManifest.clear();
  NextCache.memoryCache = undefined;
};
const later = (minutes: number) => {
  const real = performance.now.bind(performance);
  return vi.spyOn(performance, "now").mockImplementation(() => real() + minutes * 60_000);
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "page-cache-"));
  kept = path.join(root, "kept");
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

describe("the packed page cache", () => {
  it.each(Object.entries(ENTRIES))("gives an entry of kind %s back as Next's own disk read does", async (kind, data) => {
    const k = key(kind);
    const plain = () => new NextCache({ fs: nodeFs, flushToDisk: true, serverDistDir: distOf(0), revalidatedTags: [] });
    await plain().set(k, data, { ...CTX, cacheControl: CACHE_CONTROL });
    const theirs: Entry = await plain().get(k, { ...CTX, kind });

    await save(cache(), data, k);
    expect(files(kept)).toEqual([`blue${k}.zst`]);
    const ours = await cache().get(k, { ...CTX, kind });
    expect(ours?.value).toEqual(theirs.value);
    expect(ours?.cacheControl).toEqual(theirs.cacheControl);
    expect(Math.abs((ours?.lastModified ?? 0) - (theirs.lastModified ?? 0))).toBeLessThan(60_000);
  });

  it("draws a page again once it's refreshed", async () => {
    await save(cache());
    expect(await read(cache())).not.toBeNull();
    await soon();
    await cache().revalidateTag(TAG);
    expect(await read(cache())).toBeNull();
  });

  it("remembers a refresh after the copy restarts, for a drawn page and for one the build wrote", async () => {
    const restarted = (): Cache => {
      restart();
      return cache();
    };
    await save(cache());
    await soon();
    await cache({ copy: "blue2" }).revalidateTag(TAG);
    await soon();
    expect(await read(restarted())).toBeNull();
    await save(cache());
    expect(await read(restarted())).not.toBeNull();
  });

  it("serves the build's own page until a newer one is packed, and never copies or changes it", async () => {
    const owner = { kind: "APP_PAGE", sourceRoute: "/perm-queue/page" };
    const k = getRouteCacheKey("/perm-queue", owner as never);
    const app = path.join(distOf(1), "app");
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, "perm-queue.html"), "built");
    fs.writeFileSync(path.join(app, "perm-queue.rsc"), "built data");
    fs.writeFileSync(path.join(app, "perm-queue.meta"), JSON.stringify({ headers: {}, routeCache: { key: k, owner, isFallback: false } }));
    // An earlier release's page never stands in front of this build's own.
    await save(cache({ copy: "green", build: 0 }), { ...ENTRIES.APP_PAGE, html: "earlier" }, k);
    expect((await read(cache(), k))?.value?.html).toBe("built");
    expect(files(app)).toHaveLength(3);
    await save(cache(), { ...ENTRIES.APP_PAGE, html: "newer" }, k);
    expect((await read(cache(), k))?.value?.html).toBe("newer");
    expect(fs.readFileSync(path.join(app, "perm-queue.html"), "utf8")).toBe("built");
  });

  it("counts a file it can't read as a page not kept", async () => {
    await save(cache());
    const file = path.join(kept, `blue${key("APP_PAGE")}.zst`);
    const whole = fs.readFileSync(file);
    for (const bytes of [Buffer.alloc(0), whole.subarray(0, 40), Buffer.from("not packed")]) {
      fs.writeFileSync(file, bytes);
      expect(await read(cache())).toBeNull();
    }
  });

  it("is Next's own cache on a server without the shared folder", async () => {
    await save(cache({ copy: "" }));
    expect(files(kept)).toEqual([]);
    expect(files(distOf(1)).some((f) => f.endsWith(".html"))).toBe(true);
  });

  it("starts in the request filter, which names no build folder", () => {
    cache();
    expect(() => new (load(MODULE))({ fs: nodeFs, flushToDisk: false, revalidatedTags: [] })).not.toThrow();
  });

  it("leaves fallback shells and stored reads to Next", async () => {
    await cache().set(key("APP_PAGE"), ENTRIES.APP_PAGE, { ...CTX, isFallback: true, cacheControl: CACHE_CONTROL });
    expect(files(kept)).toEqual([]);
    expect(files(distOf(1)).some((f) => f.endsWith(".html"))).toBe(true);
  });
});

describe("a page an earlier release drew", () => {
  const next: Release = { copy: "green", build: 2 };

  it("is served once as stale, under its own release's id, while this release draws its own", async () => {
    await save(cache());
    const page = await read(cache(next));
    expect(page?.value?.html).toBe(ENTRIES.APP_PAGE.html);
    expect(page!.lastModified! + CACHE_CONTROL.revalidate * 1000).toBeLessThan(Date.now());
    // Next adds these after its own stamp: a browser running release 2 sees both ids and loads the page whole.
    expect(page?.value?.headers).toEqual({ ...HEADERS, "x-nextjs-deployment-id": "release-1" });
    expect(page?.value?.segmentData).toBeUndefined();
    // Its data names no script: a browser starts loading those before it checks whose they are, and remembers a failure.
    expect(String(page?.value?.rscData)).toBe('0:{"b":"release-1"}\n');
    await save(cache(next), { ...ENTRIES.APP_PAGE, html: "redrawn" });
    expect((await read(cache(next)))?.value).toMatchObject({ html: "redrawn", headers: HEADERS });
    expect((await read(cache()))?.value?.html).toBe(ENTRIES.APP_PAGE.html);
  });

  it("isn't stored as this release's when drawing it again fails", async () => {
    await save(cache());
    await save(cache(next), (await read(cache(next)))!.value);
    expect(files(kept)).toEqual([`blue${key("APP_PAGE")}.zst`]);
  });

  it("is never taken for this release's own, in the same half of the store two releases on", async () => {
    await save(cache());
    restart();
    const page = await read(cache({ copy: "blue", build: 3 }));
    expect(page?.value?.headers).toMatchObject({ "x-nextjs-deployment-id": "release-1" });
    expect(String(page?.value?.rscData)).toBe('0:{"b":"release-1"}\n');
  });

  it("is never handed back to an earlier release", async () => {
    await save(cache(next));
    expect(await read(cache())).toBeNull();
  });

  it.each([
    ["the withheld names changed", { WITHHELD_FIRMS: "a,b" }],
    ["a list of withheld names was added", { WITHHELD_EMPLOYERS: "c" }],
  ])("is never shown once %s, on this release or the same one restarted", async (_, env) => {
    await save(cache());
    expect(await read(cache({ ...next, env }))).toBeNull();
    expect(await read(cache({ env }))).toBeNull();
  });

  it("is never shown once its page was refreshed, on whichever copy", async () => {
    await save(cache());
    await soon();
    await cache({ copy: "blue2" }).revalidateTag(TAG);
    expect(await read(cache(next))).toBeNull();
    // A refresh list that can't be read counts as a refresh.
    fs.writeFileSync(path.join(kept, "refreshed/blue2.jsonl"), "broken\n");
    expect(await read(cache(next))).toBeNull();
  });

  it("starts a broken refresh list again, refusing every page drawn before", async () => {
    await save(cache());
    fs.mkdirSync(path.join(kept, "refreshed"));
    fs.writeFileSync(path.join(kept, "refreshed/green.jsonl"), '[1,"_N_T_/x');
    await soon();
    await cache(next).revalidateTag("_N_T_/perm-employers/other");
    expect(fs.readFileSync(path.join(kept, "refreshed/green.jsonl"), "utf8").trim().split("\n")).toHaveLength(2);
    expect(await read(cache(next))).toBeNull();
    await soon();
    await save(cache());
    expect(await read(cache(next))).not.toBeNull();
  });

  it("isn't shown when a refresh couldn't be written down, and the refresh still happens", async () => {
    await save(cache());
    fs.writeFileSync(path.join(kept, "refreshed"), "a file where the folder goes");
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const release2 = cache(next);
    await save(release2, ENTRIES.APP_PAGE, key("APP_PAGE", "/perm-employers/own"));
    await soon();
    await release2.revalidateTag(TAG);
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
    expect(await read(release2, key("APP_PAGE", "/perm-employers/own"))).toBeNull();
    fs.rmSync(path.join(kept, "refreshed"));
    expect(await read(release2)).toBeNull();
  });

  it("is still shown when another page was refreshed", async () => {
    await save(cache());
    await soon();
    await cache().revalidateTag("_N_T_/perm-employers/other");
    expect(await read(cache(next))).not.toBeNull();
  });

  it.each([
    ["it answered 404", { ...ENTRIES.APP_PAGE, status: 404 }],
    ["it forwarded", { ...ENTRIES.APP_PAGE, status: 308 }],
  ])("isn't shown when %s", async (_, data) => {
    await save(cache(), data);
    expect(await read(cache(next))).toBeNull();
  });

  it("isn't shown after three days", async () => {
    await save(cache());
    const days = later(3 * 24 * 60 + 1);
    expect(await read(cache(next))).toBeNull();
    days.mockRestore();
    expect(await read(cache(next))).not.toBeNull();
  });

  it("goes with the page when nothing is there any more", async () => {
    await save(cache());
    await save(cache(next), null);
    expect(files(kept)).toEqual([]);
  });
});

describe("a gentle refresh", () => {
  const MAX = { expire: 31_536_000 };
  const own: Release = { copy: "green", build: 2 };
  afterEach(() => void vi.restoreAllMocks());

  it.each([
    ["running", () => {}],
    ["restarted", restart],
  ])("shows the kept page once more for an hour, then the new one, on a copy that is %s", async (_, before) => {
    await save(cache());
    await soon();
    await cache().revalidateTag(TAG, MAX);
    before();
    const page = await read(cache());
    expect(page?.value?.html).toBe(ENTRIES.APP_PAGE.html);
    expect(isOld(page)).toBe(true);
    // Refreshed again and again, the hour still runs from the first one.
    const nearly = later(50);
    await cache().revalidateTag(TAG, MAX);
    expect(await read(cache())).not.toBeNull();
    nearly.mockRestore();
    later(61);
    expect(await read(cache())).toBeNull();
  });

  it("never throws away the page drawn after it", async () => {
    await save(cache());
    await soon();
    await cache().revalidateTag(TAG, MAX);
    await soon();
    await save(cache(), { ...ENTRIES.APP_PAGE, html: "redrawn" });
    const page = await read(cache());
    expect(isOld(page)).toBe(false);
    later(45);
    expect((await read(cache()))?.value?.html).toBe("redrawn");
  });

  it.each([
    ["running", () => {}],
    ["restarted", restart],
  ])("never brings back a page refreshed for good before it, on a copy that is %s", async (_, before) => {
    await save(cache());
    await soon();
    await cache().revalidateTag(TAG);
    await soon();
    await cache().revalidateTag(TAG, MAX);
    before();
    expect(await read(cache())).toBeNull();
    expect(await read(cache(own))).toBeNull();
  });

  it("never brings back a read kept from before a refresh for good, which only Next's own list knows of", async () => {
    const { areTagsExpired } = load("next/dist/server/lib/incremental-cache/tags-manifest.external");
    const readAt = performance.timeOrigin + performance.now();
    await soon();
    await cache().revalidateTag(TAG);
    await cache().revalidateTag(TAG, MAX);
    await soon();
    expect(areTagsExpired([TAG], readAt)).toBe(true);
  });

  it("lets an earlier release's page be shown for the same hour", async () => {
    await save(cache());
    await soon();
    await cache().revalidateTag(TAG, MAX);
    expect((await read(cache(own)))?.value?.headers).toMatchObject({ "x-nextjs-deployment-id": "release-1" });
    later(61);
    expect(await read(cache(own))).toBeNull();
  });
});
