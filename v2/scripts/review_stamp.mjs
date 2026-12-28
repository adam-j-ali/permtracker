#!/usr/bin/env node
/**
 * Prints the `reviewedText` line for an article an attorney has just read and approved; it goes in the front matter
 * beside `reviewed: "YYYY-MM-DD"` (src/lib/content/review.ts). Run it only for text the attorney read.
 *
 *   node scripts/review_stamp.mjs guides <slug>     # run from v2/
 */
import { readFileSync } from "node:fs";
import matter from "gray-matter";

import { reviewFingerprint } from "../src/lib/content/review.ts";

const [type, slug] = process.argv.slice(2);
if (!type || !slug) {
  console.error("usage: node scripts/review_stamp.mjs <type> <slug>");
  process.exit(2);
}
const { data, content } = matter(readFileSync(`content/${type}/${slug}.mdx`, "utf8"));
console.log(`reviewedText: "${reviewFingerprint(data.title ?? "", data.description ?? "", content)}"`);
