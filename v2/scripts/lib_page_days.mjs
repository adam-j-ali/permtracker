/**
 * The day each page's words last changed, from git alone.
 *
 * A page's words are the words of every file it renders from (lib_page_inputs.mjs, lib_page_words.mjs), counted
 * together, all but the parts many pages carry: a form's hint or the line offering the weekly digest is on dozens of
 * pages, and a word changed there is no news about any one of them (Google's "significant" is the main content). A
 * record those parts keep by page still counts for the page it names. Starting at the newest commit, a page goes back through the history for as long as a commit's parent holds
 * the same words, and its day is the day of the commit whose every parent held different ones (or no such page). At a
 * merge a page follows the parent it agrees with, so merging a branch never counts as a change by itself, and moving a
 * sentence between two of a page's files doesn't either.
 *
 * One pass: the commits go children first, all pages at one commit share one list of files, and a file's words are read
 * once per version. Nothing here reads the files on disk, so the same commit always gives the same days.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";

import { APP, importsIn, inputsOf, routeOf } from "./lib_page_inputs.mjs";
import { readerWords } from "./lib_page_words.mjs";

/** A part this many pages render is furniture. Counted at the newest commit, and left out of every older one alike. */
const SHARED_BY = 10;
const NONE = /^0+$/;
const PAGE = /^page\.(tsx|mdx)$/;
/** What a page can render from: lib_page_inputs.mjs counts nothing outside these. */
const SCOPE = /^src\/(?:app|components|lib\/constants)\/.*\.(?:tsx?|mdx|json)$/;
const TEST = /\.(test|spec|stories)\.|__tests__/;
const inScope = (p) => SCOPE.test(p) && !TEST.test(p);

const isPage = (f) => f.startsWith(APP + "/") && PAGE.test(path.basename(f));

function runner(cwd) {
  // A version git doesn't hold is an error here, never a request for each one by itself.
  const env = { ...process.env, GIT_NO_LAZY_FETCH: "1" };
  return (args, input) => execFileSync("git", args, { cwd, env, input, maxBuffer: 1024 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
}

/** Every commit, children first, with its parents and its own day. */
function commitsOf(git) {
  return git(["log", "--topo-order", "--format=%H|%P|%cs"]).toString().trim().split("\n").map((line) => {
    const [id, parents, day] = line.split("|");
    return { id, day, parents: parents ? parents.split(" ") : [] };
  });
}

/** For each commit and parent, the files that differ: [path, the parent's version or null]. */
function changesOf(git, commits) {
  const pairs = commits.flatMap((c) => c.parents.map((p) => `${c.id} ${p}`));
  const changes = new Map(pairs.map((k) => [k, []]));
  if (!pairs.length) return changes;
  const text = git(["diff-tree", "--stdin", "--always", "-r", "--raw", "--no-renames", "--no-abbrev", "--relative", "--", "src"], pairs.join("\n") + "\n").toString();
  let at = -1;
  for (const line of text.split("\n")) {
    if (!line) continue;
    if (line[0] !== ":") {
      at++;
      if (!pairs[at]?.startsWith(line)) throw new Error(`git named ${line} where ${pairs[at]} was asked for`);
      continue;
    }
    const tab = line.indexOf("\t");
    const file = line.slice(tab + 1);
    if (!inScope(file)) continue;
    const was = line.split(" ")[2];
    changes.get(pairs[at]).push([file, NONE.test(was) ? null : was]);
  }
  if (at !== pairs.length - 1) throw new Error(`git answered ${at + 1} of ${pairs.length} comparisons`);
  return changes;
}

/** Fetches, in one request, the file versions a clone made without contents (`--filter=blob:none`) doesn't hold. */
function holdAll(git, ids, cwd) {
  const missing = git(["cat-file", "--batch-check=%(objectname)"], ids.join("\n") + "\n").toString().split("\n").filter((l) => l.endsWith(" missing")).map((l) => l.split(" ")[0]);
  if (!missing.length) return 0;
  const remote = git(["remote"]).toString().split("\n")[0] || "origin";
  execFileSync("git", ["-c", "fetch.negotiationAlgorithm=noop", "fetch", remote, "--no-tags", "--no-write-fetch-head", "--recurse-submodules=no", "--filter=blob:none", "--stdin"], {
    cwd, input: missing.join("\n") + "\n", stdio: ["pipe", "ignore", "pipe"], timeout: 180_000, maxBuffer: 1024 * 1024 * 1024,
  });
  return missing.length;
}

function readAll(git, ids) {
  const out = new Map();
  const STEP = 4000;
  for (let i = 0; i < ids.length; i += STEP) {
    const buf = git(["cat-file", "--batch"], ids.slice(i, i + STEP).join("\n") + "\n");
    for (let at = 0; at < buf.length; ) {
      const end = buf.indexOf(10, at);
      const [id, kind, size] = buf.subarray(at, end).toString().split(" ");
      if (kind !== "blob") throw new Error(`git holds no version ${id} (${kind})`);
      out.set(id, buf.subarray(end + 1, end + 1 + Number(size)));
      at = end + 1 + Number(size) + 1;
    }
  }
  return out;
}

const MASK = (1n << 64n) - 1n;

/** @returns {Map<string, {day: string, commit: string, gained: string[], lost: string[]}>} by route */
export function pageDays({ cwd = process.cwd(), why = false } = {}) {
  const git = runner(cwd);
  const commits = commitsOf(git);
  const changes = changesOf(git, commits);

  const head = new Map();
  for (const line of git(["ls-tree", "-r", "HEAD", "src"]).toString().split("\n")) {
    const tab = line.indexOf("\t");
    if (tab > 0 && inScope(line.slice(tab + 1))) head.set(line.slice(tab + 1), line.slice(0, tab).split(" ")[2]);
  }

  const ids = new Set(head.values());
  for (const list of changes.values()) for (const [, was] of list) if (was) ids.add(was);
  holdAll(git, [...ids], cwd);
  const content = readAll(git, [...ids]);

  const pages = new Set([...head.keys()].filter(isPage).map((f) => routeOf(f).slice(1)));
  const seen = new Map();
  const wordHash = new Map();
  const hashOf = (word) => {
    let h = wordHash.get(word);
    if (h === undefined) wordHash.set(word, (h = createHash("sha1").update(word).digest().readBigUInt64LE()));
    return h;
  };
  const sumOf = (words) => words.reduce((s, w) => (s + hashOf(w)) & MASK, 0n);
  const versionOf = (file, id) => {
    // The same bytes can be read two ways (a .ts and a .json, a constants file), so the name is part of the key.
    const key = `${id}:${file.startsWith("src/lib/constants/") ? "c" : ""}${path.extname(file)}`;
    let v = seen.get(key);
    if (!v) {
      const source = content.get(id).toString("utf8");
      let words = null;
      let sum = null;
      v = {
        imports: /\.(json)$/.test(file) ? [] : importsIn(source),
        words: () => (words ??= readerWords(file, source, pages)),
        sum() {
          return (sum ??= sumOf(this.words().all));
        },
      };
      seen.set(key, v);
    }
    return v;
  };

  // One commit's files, and which folders hold which.
  const treeOf = (files) => {
    const folders = new Map();
    for (const f of files.keys()) {
      const dir = path.dirname(f);
      if (folders.has(dir)) folders.get(dir).push(f);
      else folders.set(dir, [f]);
    }
    return {
      has: (p) => files.has(path.normalize(p)),
      filesIn: (dir) => (folders.get(dir) ?? []).slice().sort(),
      importsOf: (p) => versionOf(p, files.get(p)).imports,
    };
  };
  const start = new Map();
  const headTree = treeOf(head);
  const renderedBy = new Map();
  for (const f of [...head.keys()].filter(isPage)) {
    const inputs = inputsOf(f, headTree);
    start.set(routeOf(f), { file: f, inputs });
    for (const i of inputs) renderedBy.set(i, (renderedBy.get(i) ?? 0) + 1);
  }
  const shared = (f) => (renderedBy.get(f) ?? 0) >= SHARED_BY;
  /** One page's words in one file: none of a shared part's but the entry kept under the page's own name. */
  const wordsIn = (f, files, route) => {
    const { all, own } = versionOf(f, files.get(f)).words();
    return [...(shared(f) ? [] : all), ...(own.get(route.slice(1)) ?? [])];
  };
  const pageOf = (files, tree, file, inputs = inputsOf(file, tree)) => {
    const route = routeOf(file);
    let sum = 0n;
    for (const f of inputs) {
      const v = versionOf(f, files.get(f));
      if (!shared(f)) sum = (sum + v.sum()) & MASK;
      const own = v.words().own.get(route.slice(1));
      if (own) sum = (sum + sumOf(own)) & MASK;
    }
    return { file, inputs: new Set(inputs), sum };
  };
  const wordsOf = (page, files, route) => (page ? [...page.inputs].flatMap((f) => wordsIn(f, files, route)) : []);
  const less = (a, b) => {
    const left = new Map();
    for (const w of b) left.set(w, (left.get(w) ?? 0) + 1);
    return a.filter((w) => {
      const n = left.get(w) ?? 0;
      if (n) left.set(w, n - 1);
      return !n;
    });
  };

  for (const [route, { file, inputs }] of start) start.set(route, pageOf(head, headTree, file, inputs));

  const days = new Map();
  const waiting = new Map([[commits[0].id, { files: head, pages: start }]]);
  for (const { id, day, parents } of commits) {
    const here = waiting.get(id);
    if (!here) continue;
    waiting.delete(id);
    let left = here.pages;
    const before = [];
    for (const parent of parents) {
      if (!left.size) break;
      const diff = changes.get(`${id} ${parent}`);
      let files = here.files;
      let same = left;
      if (diff.length) {
        files = new Map(here.files);
        for (const [f, was] of diff) {
          if (was) files.set(f, was);
          else files.delete(f);
        }
        const touched = diff.map(([f]) => f);
        const dirs = new Set(touched.map((f) => path.dirname(f)));
        let tree = null;
        let routes = null;
        same = new Map();
        for (const [route, page] of left) {
          if (!dirs.has(path.dirname(page.file)) && !touched.some((f) => page.inputs.has(f))) {
            same.set(route, page);
            continue;
          }
          tree ??= treeOf(files);
          // A page keeps its day when only its folder's group moved: (site)/about and about are one address.
          let file = files.has(page.file) ? page.file : null;
          if (!file) {
            routes ??= new Map([...files.keys()].filter(isPage).map((f) => [routeOf(f), f]));
            file = routes.get(route) ?? null;
          }
          const then = file ? pageOf(files, tree, file) : null;
          if (then?.sum === page.sum) same.set(route, then);
          else if (why && !before.some(([r]) => r === route)) before.push([route, wordsOf(then, files, route)]);
        }
      }
      if (same.size) {
        const there = waiting.get(parent);
        if (there) for (const [route, page] of same) there.pages.set(route, page);
        else waiting.set(parent, { files, pages: new Map(same) });
        left = new Map([...left].filter(([route]) => !same.has(route)));
      }
    }
    for (const [route, page] of left) {
      const was = before.find(([r]) => r === route)?.[1] ?? [];
      const now = why ? wordsOf(page, here.files, route) : [];
      days.set(route, { day, commit: id, gained: less(now, was), lost: less(was, now) });
    }
  }
  return days;
}
