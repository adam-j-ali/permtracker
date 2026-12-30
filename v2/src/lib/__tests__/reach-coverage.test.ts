/**
 * Every part of the site is held against every other way to reach it (scripts/data/reach_coverage.json): the API,
 * the assistant connector's tool, the site's own assistant, the plugin's command, the Telegram command and the
 * extension. A new page, calculator or record set with no row fails, and so does a cell that names an address, tool,
 * choice or command the code doesn't have, or a "no:" without a reason.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { CHAT_TOOL_NAMES } from "@convex/lib/chatTools";
import { BOT_COMMANDS } from "@convex/lib/telegramCommands";
import { ASSISTANT_TOOLS, toolParams } from "@/lib/api/mcpTools";
import { ENDPOINTS } from "@/lib/api/openapi";
import { PAGE_RECORD } from "@/lib/pageRecord";
import { RECORD_SETS } from "@/lib/search/recordSets";
import { CALCULATOR_PAGES } from "@/lib/siteMap";

import coverage from "../../../scripts/data/reach_coverage.json";

vi.mock("server-only", () => ({}));
// The receipt lookup can be switched off; its code is what the list is held against.
vi.mock("@/lib/api/receiptLookupOpen", () => ({ receiptLookupOpen: () => true }));

const COLUMNS = ["api", "tool", "assistant", "plugin", "telegram", "extension"] as const;
type Column = (typeof COLUMNS)[number];
type Row = Record<Column, string> & { name: string; pages?: string[]; sets?: string[] };
const ROWS = coverage.rows as Row[];
const WHY = new Set(Object.keys(coverage.why));

const root = (...p: string[]) => join(process.cwd(), ...p);
const EXTENSION_SOURCE = ["route.ts", "lookups.ts", "account.ts"].map((f) => readFileSync(root("extension/src", f), "utf8")).join("\n");
const SETS = new Set(RECORD_SETS.map((s) => s.key));

/** A tool cell is a tool's name, then the choices a call makes: `get_uscis_figures about=premium`. */
function toolExists(cell: string): boolean {
  const [name, ...choices] = cell.split(" ");
  const tool = ASSISTANT_TOOLS.find((t) => t.name === name);
  if (!tool) return false;
  const params = toolParams(tool, ENDPOINTS.filter((e) => e.id in tool.ops));
  return choices.every((choice) => {
    const [key, value = ""] = choice.split("=");
    const param = params.find((p) => p.name === key);
    if (!param) return false;
    if (key === "list") return SETS.has(value);
    return !param.enum || param.enum.includes(value);
  });
}

const each = (cell: string, has: (word: string) => boolean) => cell.split(" ").every(has);

const EXISTS: Readonly<Record<Column, (cell: string) => boolean>> = {
  api: (c) => each(c, (w) => ENDPOINTS.some((e) => e.path === w)),
  tool: toolExists,
  assistant: (c) => each(c, (w) => (CHAT_TOOL_NAMES as readonly string[]).includes(w)),
  plugin: (c) => each(c, (w) => existsSync(root("claude-plugin/commands", `${w}.md`))),
  telegram: (c) => each(c, (w) => BOT_COMMANDS.some((b) => b.command === w)),
  extension: (c) => each(c, (w) => EXTENSION_SOURCE.includes(`"${w}"`) || EXTENSION_SOURCE.includes(`/api/extension/${w}`)),
};

/** What's wrong with one row's cells, one line each. */
function faults(row: Row): string[] {
  return COLUMNS.flatMap((col) => {
    const cell = row[col];
    if (!cell) return [`${row.name}: no ${col}, and no reason why`];
    if (cell.startsWith("no: ")) return WHY.has(cell.slice(4)) ? [] : [`${row.name}: "${cell}" gives no reason in "why"`];
    return EXISTS[col](cell) ? [] : [`${row.name}: ${col} "${cell}" isn't in the code`];
  });
}

const PAGES = [...new Set([...PAGE_RECORD.map((p) => p.path), ...CALCULATOR_PAGES.map((p) => p.href)])];
const claimed = (key: "pages" | "sets") => ROWS.flatMap((r) => r[key] ?? []);

describe("every part of the site against every way to reach it", () => {
  it("gives each cell an answer or a reason", () => {
    expect(ROWS.flatMap(faults)).toEqual([]);
  });

  it.each([
    ["pages", PAGES],
    ["sets", [...SETS]],
  ] as const)("holds each of the site's %s in exactly one row", (key, all) => {
    const held = claimed(key);
    expect(all.filter((x) => !held.includes(x))).toEqual([]);
    expect(held.filter((x) => !(all as readonly string[]).includes(x))).toEqual([]);
    expect(held.filter((x, i) => held.indexOf(x) !== i)).toEqual([]);
  });

  it("notices a cell that names nothing, and one left empty", () => {
    const bad = { name: "x", api: "/nope", tool: "get_uscis_figures about=nope", assistant: "", plugin: "no: whatever", telegram: "today", extension: "case" };
    expect(faults(bad)).toEqual([
      'x: api "/nope" isn\'t in the code',
      'x: tool "get_uscis_figures about=nope" isn\'t in the code',
      "x: no assistant, and no reason why",
      'x: "no: whatever" gives no reason in "why"',
    ]);
  });
});
