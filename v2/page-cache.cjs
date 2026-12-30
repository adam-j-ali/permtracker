"use strict";
/**
 * The site's page cache: Next's own, with each rendered page kept on disk as one compressed file that outlives its release.
 *
 * Next writes a rendered page as an .html, .rsc and .meta file and a folder of segments, about 800 KB in some fifteen
 * files, inside its release's own folder. The disk's budget holds a few thousand such pages and the site has over 100,000
 * addresses, so most visits to a company's or a receipt block's page drew it again; and a release began with none, so
 * for an hour after each one visitors waited while everything was drawn from nothing. Packed (zstd, level 3) a page is
 * about a seventh of the size and one file, so the same budget holds about seven times the pages.
 *
 * PAGE_CACHE_DIR names the folder, and PAGE_CACHE_COPY the copy (blue, blue2, green, green2); without both this is Next's
 * own cache, unchanged. Each slot writes its own half of the folder, so a release being checked never changes a page the
 * live one serves. Where this release hasn't drawn a page yet, the newest one an EARLIER release drew is served once more
 * while this release draws its own behind it (Next's stale-while-revalidate). Its scripts are still there: the deploy
 * keeps every release's build files for three weeks. A browser that already runs this release must never mix the two, so
 * the page goes out under its own release's id, and such a browser loads it whole (`handedOn`). An earlier page is never
 * handed on when:
 *   - the names withheld at their owners' request changed since, or Next did (`terms`);
 *   - its page was refreshed after it was drawn (each copy writes its refreshes down, in REFRESHED), unless gently and
 *     within SHOWN_AFTER_REFRESH_MS (`refreshPage`: the page is shown once more while the new one is drawn);
 *   - it's older than HANDED_ON_DAYS, was drawn before NOTHING_BEFORE, or was anything but a page that answered 200.
 *
 * The written refreshes cover this release's own pages too: Next remembers a refresh only while a copy runs, so after a
 * restart it would show a page that was refreshed before it, and a new release one baked minutes before its data changed.
 *
 * Only the disk part of a page's entry is ours. Tags, refreshes, the copy in memory, the build's own pages and every
 * other kind of entry stay Next's code. A file that can't be read counts as "not kept", so the page is drawn.
 *
 * `scripts/oracle/bin/permtracker-prune` removes the least used files (test_prune.py), and
 * `src/lib/__tests__/page-cache.test.ts` runs this against the installed Next.
 */
const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs");
const { appendFile, mkdir, open, readFile, rename, rm, stat, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const zlib = require("node:zlib");

const { NEXT_CACHE_TAGS_HEADER, NEXT_NAV_DEPLOYMENT_ID_HEADER } = require("next/dist/lib/constants");
const FileSystemCache = require("next/dist/server/lib/incremental-cache/file-system-cache").default;
const { areTagsExpired } = require("next/dist/server/lib/incremental-cache/tags-manifest.external");
const { ROUTE_CACHE_DIRECTORY } = require("next/dist/server/lib/route-cache-key");
const { version: NEXT_VERSION } = require("next/package.json");

const compress = promisify(zlib.zstdCompress);
const decompress = promisify(zlib.zstdDecompress);

const EXTENSION = ".zst";
const REFRESHED = "refreshed";
const PAGE_KINDS = new Set(["APP_PAGE", "APP_ROUTE", "PAGES"]);
const HEADER_BYTES = 4;
const DAY_MS = 24 * 60 * 60 * 1000;
const HANDED_ON_DAYS = 3;
const REFRESHES_KEPT_DAYS = 30;
/** How long after its first gentle refresh a page may still be shown while the new one is drawn; then the visitor waits. */
const SHOWN_AFTER_REFRESH_MS = 60 * 60 * 1000;
/** Raised to its own time by a release that corrects something no reader may be shown again. */
const NOTHING_BEFORE = Date.parse("2026-12-30T00:00:00Z");

const SLOTS = ["blue", "green"];
const COPIES = SLOTS.flatMap((slot) => [slot, `${slot}2`]);
const DIR = process.env.PAGE_CACHE_DIR || "";
const COPY = process.env.PAGE_CACHE_COPY || "";
const SLOT = COPY.replace(/2$/, "");
const PACKED = Boolean(DIR) && COPIES.includes(COPY);

/** What two releases must share for one's page to be shown by the other: the withheld names and Next itself. */
const TERMS = createHash("sha256")
  .update(JSON.stringify([NEXT_VERSION, ...Object.entries(process.env).filter(([name]) => name.startsWith("WITHHELD_")).sort()]))
  .digest("hex");

const now = () => Math.floor(performance.timeOrigin + performance.now());
const STARTED = now();

/** Whether a read or a write is of a whole rendered page (never a fallback shell or a partly rendered one). */
function wholePage(key, ctx) {
  const [, folder, kind] = key.split("/");
  return folder === ROUTE_CACHE_DIRECTORY && PAGE_KINDS.has(kind) && !ctx.isFallback && !ctx.isRoutePPREnabled;
}

/** The file a page is packed in, or null for an address that would leave its slot's folder. */
function packedFile(slot, key) {
  const base = path.join(DIR, slot);
  const file = path.join(base, `${key}${EXTENSION}`);
  return file.startsWith(base + path.sep) ? file : null;
}

let build;

/**
 * This build: when it was made (a page is only handed on forwards, never back from a release still being checked) and
 * its release's id, which its answers carry. Next gives every build of a site with such an id the same BUILD_ID, so the
 * release's id alone says whose page it is. Read once: Next makes a cache for every request.
 */
function buildOf(serverDistDir) {
  if (build) return build;
  const file = path.join(serverDistDir, "..", "BUILD_ID");
  const { config } = JSON.parse(fs.readFileSync(path.join(serverDistDir, "..", "required-server-files.json"), "utf8"));
  build = { at: Math.floor(fs.statSync(file).mtimeMs), deployment: config.deploymentId };
  return build;
}

/** One buffer: the header's length, the header, then each part's bytes in the header's order. */
function pack(data, cacheControl, lastModified, build) {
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
      build,
      terms: TERMS,
      parts: parts.map(([name], i) => [name, buffers[i].length]),
    }),
  );
  const length = Buffer.alloc(HEADER_BYTES);
  length.writeUInt32BE(header.length);
  return Buffer.concat([length, header, ...buffers]);
}

/** The entry as Next's own disk read returns it, with the build and the terms it was drawn under. */
function unpack(bytes) {
  let at = HEADER_BYTES + bytes.readUInt32BE(0);
  const { kind, headers, status, postponed, segments, cacheControl, lastModified, build, terms, parts } = JSON.parse(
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
  return { entry: { lastModified, cacheControl, value }, build, terms };
}

async function readPacked(slot, key) {
  const file = packedFile(slot, key);
  try {
    const page = file && unpack(await decompress(await readFile(file)));
    return page && page.terms === TERMS && page.entry.value.kind === key.split("/")[2] ? page : null;
  } catch {
    return null;
  }
}

const tagsOf = (entry) => {
  const tags = entry.value.headers?.[NEXT_CACHE_TAGS_HEADER];
  return typeof tags === "string" ? tags.split(",") : [];
};

/** In a copy's list this stands for every page: its refreshes up to then can't be told apart any more. */
const EVERY_PAGE = "*";
/** Before a tag in a list: refreshed gently. */
const GENTLE = "~";
const refreshesFile = (copy) => path.join(DIR, REFRESHED, `${copy}.jsonl`);

/** `gone`: when each tag was last refreshed for good. `gentle`: its gentle refreshes, oldest first. */
const noRefreshes = () => ({ gone: new Map(), gentle: new Map() });
const refreshes = new Map(COPIES.map((copy) => [copy, { ino: 0, read: 0, at: noRefreshes() }]));

/** Adds a list's lines, `[ms, ...tags]` each, to what is known of each tag. Throws on a line it can't read. */
function addRefreshes(text, at) {
  for (const line of text.split("\n").filter(Boolean)) {
    const [when, ...tags] = JSON.parse(line);
    for (const tag of tags) {
      if (!tag.startsWith(GENTLE)) {
        at.gone.set(tag, Math.max(when, at.gone.get(tag) ?? 0));
        continue;
      }
      const times = [...(at.gentle.get(tag.slice(GENTLE.length)) ?? []), when];
      // Of those past the limit only the newest still says anything.
      while (times.length > 1 && times[1] <= when - SHOWN_AFTER_REFRESH_MS) times.shift();
      at.gentle.set(tag.slice(GENTLE.length), times);
    }
  }
  return at;
}

/** Each tag's refreshes on a copy, by any release that ran there. Only what the file gained is read. */
async function refreshedOn(copy) {
  const file = refreshesFile(copy);
  const { size, ino } = await stat(file).catch(() => ({ size: 0, ino: 0 }));
  let seen = refreshes.get(copy);
  if (seen.ino !== ino || size < seen.read) refreshes.set(copy, (seen = { ino, read: 0, at: noRefreshes() }));
  if (size === seen.read) return seen.at;
  const from = seen.read;
  const handle = await open(file);
  const { buffer, bytesRead } = await handle.read(Buffer.alloc(size - from), 0, size - from, from).finally(() => handle.close());
  const whole = buffer.subarray(0, buffer.lastIndexOf("\n", bytesRead - 1) + 1);
  addRefreshes(whole.toString("utf8"), seen.at);
  seen.read = Math.max(seen.read, from + whole.length);
  return seen.at;
}

/**
 * This copy's own list, with only the refreshes that still say something and nothing too old to matter. A list with a line that can't be read
 * (a copy stopped while writing) starts again from one line that refuses every page so far.
 */
async function trimRefreshes() {
  const file = refreshesFile(COPY);
  await mkdir(path.dirname(file), { recursive: true });
  let at;
  try {
    at = addRefreshes(await readFile(file, "utf8").catch(() => ""), noRefreshes());
  } catch {
    at = { gone: new Map([[EVERY_PAGE, now()]]), gentle: new Map() };
  }
  const gentle = [...at.gentle].flatMap(([tag, times]) => times.map((when) => [`${GENTLE}${tag}`, when]));
  const kept = [...at.gone, ...gentle].filter(([, when]) => when > now() - REFRESHES_KEPT_DAYS * DAY_MS);
  await writeFile(`${file}.tmp`, kept.map(([tag, when]) => `${JSON.stringify([when, tag])}\n`).join(""));
  await rename(`${file}.tmp`, file);
}

/**
 * What the refreshes since a page was drawn, on any copy and by any release, leave of it: "gone", "old" (shown while the
 * new one is drawn) or "current". Throws when a list can't be read.
 */
async function sinceDrawn(entry) {
  const lists = await Promise.all(COPIES.map(refreshedOn));
  const tags = [...tagsOf(entry), EVERY_PAGE];
  const isSince = (when) => when >= entry.lastModified;
  if (lists.some(({ gone }) => tags.some((tag) => isSince(gone.get(tag) ?? 0)))) return "gone";
  const gentle = lists.flatMap((at) => tags.flatMap((tag) => at.gentle.get(tag) ?? [])).filter(isSince);
  if (gentle.some((when) => when <= now() - SHOWN_AFTER_REFRESH_MS)) return "gone";
  return gentle.length ? "old" : "current";
}

const isTimed = (entry) => typeof entry.cacheControl?.revalidate === "number";

/** A page dated so that Next serves it once and draws the new one behind it. */
const asOld = (entry) => ({ ...entry, lastModified: Math.min(entry.lastModified, now() - entry.cacheControl.revalidate * 1000 - 1) });

let trimmed;
/** Whether every refresh this process made was written down; once one wasn't, it hands nothing on. */
let allListed = true;

/** Whether an earlier release's page may be shown once more. */
async function mayHandOn({ entry, build }, mine) {
  if (build.at >= mine.at || !build.deployment || !mine.deployment || entry.value.kind !== "APP_PAGE" || (entry.value.status ?? 200) !== 200) return false;
  if (!isTimed(entry)) return false;
  if (entry.lastModified < Math.max(NOTHING_BEFORE, now() - HANDED_ON_DAYS * DAY_MS)) return false;
  return (await sinceDrawn(entry).catch(() => "gone")) !== "gone";
}

class PageCache extends FileSystemCache {
  constructor(ctx) {
    super(ctx);
    // The request filter (middleware) builds one too, with no build folder: it holds no pages, so it stays Next's own.
    if (!PACKED || !ctx.serverDistDir) return;
    // The same cache with no disk writes: the copy in memory, and reads of what the build itself wrote.
    this.unwritten = new FileSystemCache({ ...ctx, flushToDisk: false });
    this.build = buildOf(ctx.serverDistDir);
  }

  async get(key, ctx) {
    if (!this.build || !wholePage(key, ctx)) return super.get(key, ctx);
    const own = await this.drawnHere(key, ctx);
    if (!own) return this.handedOn(key);
    // A page drawn since this copy started is also in Next's own memory of refreshes, so a list that can't be read costs nothing.
    const left = await sinceDrawn(own).catch(() => (own.lastModified < STARTED ? "gone" : "current"));
    if (left === "current") return own;
    return left === "old" && isTimed(own) ? asOld(own) : null;
  }

  /** This release's own page: in memory, packed, or as the build wrote it. */
  async drawnHere(key, ctx) {
    if (!FileSystemCache.memoryCache?.get(key)) {
      const page = await readPacked(SLOT, key);
      if (page && page.build.deployment === this.build.deployment) {
        FileSystemCache.memoryCache?.set(key, page.entry);
        return areTagsExpired(tagsOf(page.entry), page.entry.lastModified) ? null : page.entry;
      }
    }
    return this.unwritten.get(key, ctx);
  }

  /**
   * The newest page an earlier release drew here, served once while this release draws its own behind it (`asOld`).
   *
   * Its data stays behind. A browser already on this release would read it with its own scripts, and it starts loading the
   * scripts the data names BEFORE it checks whose data it is; that load fails, the tab remembers the failure, and the next
   * page needing the same script breaks. So a data answer holds the earlier release's id alone, and the page's header says
   * the same beside the id Next stamps on every answer: the two match no browser, and each loads the whole page. The
   * pieces a link pre-loads carry no headers of the page's, so they stay behind too.
   */
  async handedOn(key) {
    if (!allListed) return null;
    let newest = null;
    for (const slot of SLOTS) {
      const page = await readPacked(slot, key);
      if (page && page.entry.lastModified > (newest?.entry.lastModified ?? 0) && (await mayHandOn(page, this.build))) {
        newest = page;
      }
    }
    if (!newest) return null;
    const { entry, build: drawnBy } = newest;
    const headers = { ...entry.value.headers, [NEXT_NAV_DEPLOYMENT_ID_HEADER]: drawnBy.deployment };
    const rscData = Buffer.from(`0:${JSON.stringify({ b: drawnBy.deployment })}\n`);
    return { ...asOld(entry), value: { ...entry.value, headers, rscData, segmentData: undefined } };
  }

  async set(key, data, ctx) {
    if (!this.build || !this.flushToDisk || !wholePage(key, ctx) || (data && !PAGE_KINDS.has(data.kind))) return super.set(key, data, ctx);
    await this.unwritten.set(key, data, ctx);
    if (!data) {
      // Nothing is there any more, so nothing an earlier release drew may be shown either.
      await Promise.all(SLOTS.map((slot) => packedFile(slot, key)).map((file) => file && rm(file, { force: true })));
      return;
    }
    const file = packedFile(SLOT, key);
    // When drawing it fails, Next keeps the page it had for a few seconds more. One that was handed on isn't this release's.
    if (!file || data.headers?.[NEXT_NAV_DEPLOYMENT_ID_HEADER]) return;
    const bytes = await compress(pack(data, ctx.cacheControl, now(), this.build));
    const folder = path.dirname(file);
    const partial = path.join(folder, `${randomUUID()}.tmp`);
    await mkdir(folder, { recursive: true });
    try {
      await writeFile(partial, bytes);
      await rename(partial, file);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }

  /**
   * With `durations` the refresh is a gentle one, and Next is given no time of its own: a date it holds for later throws
   * away the page drawn meanwhile, and takes the place of an earlier refresh for good, which would bring back a page
   * something was removed from. The limit is the lists' (`sinceDrawn`).
   */
  async revalidateTag(tags, durations) {
    if (PACKED) {
      // Written first, so no earlier release's page slips in between; a list that can't be written never stops a refresh.
      try {
        await (trimmed ??= trimRefreshes());
        await appendFile(refreshesFile(COPY), `${JSON.stringify([now(), ...[tags].flat().map((tag) => `${durations ? GENTLE : ""}${tag}`)])}\n`);
      } catch (error) {
        trimmed = undefined;
        allListed = false;
        console.error("[page-cache] a refresh couldn't be written down, so no earlier release's page is shown here", error);
      }
    }
    return super.revalidateTag(tags, durations && {});
  }
}

module.exports = PageCache;
