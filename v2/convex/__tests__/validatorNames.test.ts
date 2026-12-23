// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * Convex's own rule, checked before a deploy does: a field in an object validator is a plain identifier. A name with a
 * hyphen passes the typecheck and every test, and the push then refuses the whole deploy.
 */
import { describe, expect, it } from "vitest";

import schema from "../schema";

const modules = import.meta.glob(["../**/*.ts", "!../**/__tests__/**", "!../_generated/**", "!../**/*.test.ts", "!../**/*.d.ts", "!../**/*.config.ts"]);
const NAME = /^[A-Za-z][A-Za-z0-9_]*$|^_(id|creationTime)$/;

/** Every object validator's field names inside an exported validator. */
function badNames(json: unknown): string[] {
  if (!json || typeof json !== "object") return [];
  if (Array.isArray(json)) return json.flatMap(badNames);
  const o = json as Record<string, unknown>;
  const own = o.type === "object" && o.value && typeof o.value === "object" ? Object.keys(o.value).filter((k) => !NAME.test(k)) : [];
  return [...own, ...Object.values(o).flatMap(badNames)];
}

describe("validator field names", () => {
  it("knows a bad name from a good one", () => {
    const field = { fieldType: { type: "number" }, optional: false };
    expect(badNames({ type: "object", value: { "a-b": field, ab: field } })).toEqual(["a-b"]);
  });

  it("are plain identifiers in every table", () => {
    const tables = JSON.parse((schema as unknown as { export(): string }).export()) as { tables: { tableName: string; documentType: unknown }[] };
    expect(tables.tables.length).toBeGreaterThan(40);
    expect(tables.tables.flatMap((t) => badNames(t.documentType).map((n) => `${t.tableName}.${n}`))).toEqual([]);
  });

  it("are plain identifiers in every function's arguments and answers", async () => {
    const bad: string[] = [];
    let seen = 0;
    for (const [path, load] of Object.entries(modules)) {

      const m = (await load()) as Record<string, unknown>;
      for (const [name, fn] of Object.entries(m)) {
        const f = fn as { exportArgs?: () => string; exportReturns?: () => string } | null;
        if (typeof f?.exportArgs !== "function") continue;
        seen++;
        for (const read of [f.exportArgs, f.exportReturns]) if (read) bad.push(...badNames(JSON.parse(read())).map((n) => `${path} ${name}: ${n}`));
      }
    }
    expect(seen).toBeGreaterThan(300);
    expect(bad).toEqual([]);
  }, 60_000);
});
