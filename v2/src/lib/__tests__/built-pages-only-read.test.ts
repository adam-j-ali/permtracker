/**
 * The site's two server copies share one set of built pages by hard link (scripts/oracle/bin/permtracker-deploy,
 * copy_second), which is safe only while Next never writes in .next/server/app: a page rewritten there by one copy
 * would change under the other. This runs the installed Next's own disk cache over a built page, reads it, refreshes
 * it, and checks the built files are as they were. If a new Next fails it, copy_second must copy that folder again.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import FileSystemCache from "next/dist/server/lib/incremental-cache/file-system-cache";
import { nodeFs } from "next/dist/server/lib/node-fs-methods";
import { getRouteCacheKey } from "next/dist/server/lib/route-cache-key";

const OWNER = { kind: "APP_PAGE", sourceRoute: "/perm-queue/page" } as never;
const KEY = getRouteCacheKey("/perm-queue", OWNER);
const HEADERS = { "x-next-cache-tags": "_N_T_/perm-queue" };

let dist: string;

function built(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of fs.readdirSync(path.join(dist, "app"), { recursive: true, encoding: "utf8" })) {
    const file = path.join(dist, "app", name);
    if (fs.statSync(file).isFile()) {
      out[name] = `${createHash("sha1").update(fs.readFileSync(file)).digest("hex")} ${fs.statSync(file).mtimeMs}`;
    }
  }
  return out;
}

function cache() {
  return new FileSystemCache({ fs: nodeFs, flushToDisk: true, serverDistDir: dist, revalidatedTags: [] } as never);
}

beforeEach(() => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), "built-pages-"));
  const app = path.join(dist, "app");
  fs.mkdirSync(path.join(app, "perm-queue.segments"), { recursive: true });
  fs.writeFileSync(path.join(app, "perm-queue.html"), "built");
  fs.writeFileSync(path.join(app, "perm-queue.rsc"), "built data");
  fs.writeFileSync(path.join(app, "perm-queue.segments", "_index.segment.rsc"), "built part");
  fs.writeFileSync(
    path.join(app, "perm-queue.meta"),
    JSON.stringify({ headers: HEADERS, segmentPaths: ["/_index"], routeCache: { key: KEY, owner: OWNER, isFallback: false } }),
  );
});

afterEach(() => {
  fs.rmSync(dist, { recursive: true, force: true });
});

describe("the built pages the two server copies share", () => {
  it("are only read when a page is served and refreshed", async () => {
    const before = built();
    expect(Object.keys(before)).toHaveLength(4);
    const ctx = { kind: "APP_PAGE", isFallback: false, isRoutePPREnabled: false } as never;

    const first = await cache().get(KEY, ctx);
    expect((first?.value as { html?: string } | null)?.html).toBe("built");
    expect(built()).toEqual(before);

    await cache().set(
      KEY,
      { kind: "APP_PAGE", html: "refreshed", rscData: Buffer.from("new data"), headers: HEADERS, status: 200, postponed: undefined, segmentData: new Map([["/_index", Buffer.from("new part")]]) } as never,
      { isFallback: false, isRoutePPREnabled: false, cacheControl: { revalidate: 60, expire: undefined } } as never,
    );
    expect(built()).toEqual(before);

    const second = await cache().get(KEY, ctx);
    expect((second?.value as { html?: string } | null)?.html).toBe("refreshed");
    expect(fs.existsSync(path.join(dist, `${KEY}.html`))).toBe(true);
  });
});
