/** A case's groups (convex/lib/groups.ts): who may set or read them, the limits, and that they stay in the account. */
import { describe, expect, it } from "vitest";

import { GROUP_NAME_MAX, GROUPS_PER_ACCOUNT_MAX, GROUPS_PER_CASE_MAX, groupsToStore, importedGroups } from "../lib/groups";

const spelt = (...names: string[]) => new Map(names.map((n) => [n.toLowerCase(), n]));
const many = (n: number) => Array.from({ length: n }, (_, i) => `Group ${i}`);

describe("the limits", () => {
  it("takes the account's spelling, and one name once however it's typed", () => {
    expect(groupsToStore(["  acme   2026 ", "ACME 2026", ""], [], spelt("Acme 2026"))).toEqual({ ok: true, groups: ["Acme 2026"] });
  });

  it("refuses a name, a case and an account past its size", () => {
    expect(groupsToStore(["x".repeat(GROUP_NAME_MAX)], [], new Map()).ok).toBe(true);
    expect(groupsToStore(["x".repeat(GROUP_NAME_MAX + 1)], [], new Map()).ok).toBe(false);
    expect(groupsToStore(many(GROUPS_PER_CASE_MAX + 1), [], new Map())).toMatchObject({ ok: false, caseFull: true });
    const full = spelt(...many(GROUPS_PER_ACCOUNT_MAX));
    expect(groupsToStore(["One more"], [], full).ok).toBe(false);
    expect(groupsToStore(["group 1"], [], full).ok).toBe(true);
  });

  it("lets a case saved before the limits keep what it holds", () => {
    const held = [...many(GROUPS_PER_CASE_MAX + 2), "y".repeat(90)];
    expect(groupsToStore(held, held, new Map())).toEqual({ ok: true, groups: held });
  });

  it("cuts an imported file's groups to fit", () => {
    const got = importedGroups(["z".repeat(90), ...many(GROUPS_PER_CASE_MAX + 5)], new Map());
    expect(got).toHaveLength(GROUPS_PER_CASE_MAX);
    expect(got[0]).toHaveLength(GROUP_NAME_MAX);
  });
});
