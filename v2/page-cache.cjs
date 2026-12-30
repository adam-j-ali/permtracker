"use strict";
/**
 * The site's page cache: Next's own, with each rendered page kept on disk as one compressed file.
 *
 * Next writes a rendered page as an .html, .rsc and .meta file and a folder of segments, about 800 KB in some fifteen
 * files. The disk's budget holds a few thousand such pages, and the site has over 100,000 addresses, so most visits to
 * a company's or a receipt block's page drew it again. Packed (zstd, level 3) a page is about a seventh of the size and
 * one file, so the same budget holds about seven times the pages, the clean-up job walks fewer files, and a reader
 * never meets half a page (the file is renamed into place).
 *
 * Only the disk part of a page's entry is ours. Tags, refreshes, the copy in memory, the build's own pages and every
 * other kind of entry stay Next's code. A file that can't be read counts as "not kept", so the page is drawn.
 *
 * PAGE_CACHE_PACKED=1 (the server's environment) turns it on. Off, pages are written as Next writes them and packed
 * files already there are still read, so the switch can go either way under a running release.
 *
 * `scripts/oracle/bin/permtracker-prune` removes the least used files (test_prune.py), and
 * `src/lib/__tests__/page-cache.test.ts` runs this against the installed Next.
 */
const { randomUUID } = require("node:crypto");
const { mkdir, readFile, rename, rm, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const zlib = require("node:zlib");

const { NEXT_CACHE_TAGS_HEADER } = require("next/dist/lib/constants");
const FileSystemCache = require("next/dist/server/lib/incremental-cache/file-system-cache").default;
const { areTagsExpired } = require("next/dist/server/lib/incremental-cache/tags-manifest.external");
const { ROUTE_CACHE_DIRECTORY } = require("next/dist/server/lib/route-cache-key");

const compress = promisify(zlib.zstdCompress);
const decompress = promisify(zlib.zstdDecompress);

const PACKED = process.env.PAGE_CACHE_PACKED === "1";
const EXTENSION = ".zst";
const PAGE_KINDS = new Set(["APP_PAGE", "APP_ROUTE", "PAGES"]);
const HEADER_BYTES = 4;

/** Whether a read or a write is of a whole rendered page (never a fallback shell or a partly rendered one). */
function wholePage(key, kind, ctx) {
  return PAGE_KINDS.has(kind) && key.startsWith(`/${ROUTE_CACHE_DIRECTORY}/`) && !ctx.isFallback && !ctx.isRoutePPREnabled;
}

/** One buffer: the header's length, the header, then each part's bytes in the header's order. */
function pack(data, cacheControl, lastModified) {
  const parts = [];
  if (data.kind === "APP_ROUTE") parts.push(["body", data.body]);
  else parts.push(["html", data.html]);
  if (data.kind === "PAGES") parts.push(["pageData", JSON.stringify(data.pageData)]);
  if (data.kind === "APP_PAGE") {
    parts.push(["rscData", data.rscData]);
    for (const [name, bytes] of data.segmentData ?? []) parts.push([`segment:${name}`, bytes]);
  }
  const buffers = parts.map(([, bytes]) => (Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)));
  const header = Buffer.from(
    JSON.stringify({
      kind: data.kind,
      headers: data.headers,
      status: data.status,
      postponed: data.postponed,
      segments: Boolean(data.segmentData),
      cacheControl,
      lastModified,
      parts: parts.map(([name], i) => [name, buffers[i].length]),
    }),
  );
  const length = Buffer.alloc(HEADER_BYTES);
  length.writeUInt32BE(header.length);
  return Buffer.concat([length, header, ...buffers]);
}

/** The entry as Next's own disk read returns it. */
function unpack(bytes) {
  let at = HEADER_BYTES + bytes.readUInt32BE(0);
  const { kind, headers, status, postponed, segments, cacheControl, lastModified, parts } = JSON.parse(
    bytes.toString("utf8", HEADER_BYTES, at),
  );
  const found = new Map();
  const segmentData = new Map();
  for (const [name, length] of parts) {
    const part = bytes.subarray(at, (at += length));
    // A copy: the entry stays in memory, and a view would hold the whole file's bytes there with it.
    if (name.startsWith("segment:")) segmentData.set(name.slice("segment:".length), Buffer.from(part));
    else found.set(name, name === "rscData" ? Buffer.from(part) : part);
  }
  if (at !== bytes.length) throw new Error("a packed page of the wrong length");
  const value = { kind, headers, status };
  if (kind === "APP_ROUTE") value.body = found.get("body");
  else value.html = found.get("html").toString("utf8");
  if (kind === "PAGES") value.pageData = JSON.parse(found.get("pageData").toString("utf8"));
  if (kind === "APP_PAGE") {
    Object.assign(value, { rscData: found.get("rscData"), postponed, segmentData: segments ? segmentData : undefined });
  }
  return { lastModified, cacheControl, value };
}

class PageCache extends FileSystemCache {
  constructor(ctx) {
    super(ctx);
    // The same cache with no disk writes: the copy in memory, and reads of what the build or Next itself wrote.
    this.unwritten = new FileSystemCache({ ...ctx, flushToDisk: false });
  }

  async get(key, ctx) {
    if (!wholePage(key, ctx.kind, ctx)) return super.get(key, ctx);
    if (!FileSystemCache.memoryCache?.get(key)) {
      const entry = await this.readPacked(key, ctx.kind);
      if (entry) {
        FileSystemCache.memoryCache?.set(key, entry);
        const tags = entry.value.headers?.[NEXT_CACHE_TAGS_HEADER];
        return typeof tags === "string" && areTagsExpired(tags.split(","), entry.lastModified) ? null : entry;
      }
    }
    // Unpacked, Next copies a page of the build's into its own folder on the first read. Packed, it's read where it is.
    return PACKED ? this.unwritten.get(key, ctx) : super.get(key, ctx);
  }

  async set(key, data, ctx) {
    if (!data || !this.flushToDisk || !wholePage(key, data.kind, ctx)) return super.set(key, data, ctx);
    const file = this.getFilePath(`${key}${EXTENSION}`, data.kind);
    if (!PACKED) {
      // Next's files are read only once no packed one stands in front of them.
      await super.set(key, data, ctx);
      return rm(file, { force: true });
    }
    const lastModified = Math.floor(performance.timeOrigin + performance.now());
    await this.unwritten.set(key, data, ctx);
    const bytes = await compress(pack(data, ctx.cacheControl, lastModified));
    const partial = `${file}.${randomUUID()}.tmp`;
    await mkdir(path.dirname(file), { recursive: true });
    try {
      await writeFile(partial, bytes);
      await rename(partial, file);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }

  async readPacked(key, kind) {
    try {
      const entry = unpack(await decompress(await readFile(this.getFilePath(`${key}${EXTENSION}`, kind))));
      return entry.value.kind === kind ? entry : null;
    } catch {
      return null;
    }
  }
}

module.exports = PageCache;
