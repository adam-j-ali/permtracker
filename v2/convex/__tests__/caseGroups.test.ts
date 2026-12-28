/** A case's groups (convex/lib/groups.ts): who may set or read them, the limits, and that they stay in the account. */
import { describe, expect, it } from "vitest";

import { GROUP_NAME_MAX, GROUPS_PER_ACCOUNT_MAX, GROUPS_PER_CASE_MAX, accountGroups, groupsToStore, importedGroups } from "../lib/groups";

const none = () => accountGroups([]);
const spelt = (...names: string[]) => accountGroups(names.map((n) => ({ tags: [n] })));
const many = (n: number) => Array.from({ length: n }, (_, i) => `Group ${i}`);

describe("the limits", () => {
  it("takes the account's spelling, and one name once however it's typed", () => {
    expect(groupsToStore(["  acme   2026 ", "ACME 2026", ""], [], spelt("Acme 2026"))).toEqual({ ok: true, groups: ["Acme 2026"] });
  });

  it("refuses a name, a case and an account past its size", () => {
    expect(groupsToStore(["x".repeat(GROUP_NAME_MAX)], [], none()).ok).toBe(true);
    expect(groupsToStore(["x".repeat(GROUP_NAME_MAX + 1)], [], none()).ok).toBe(false);
    expect(groupsToStore(many(GROUPS_PER_CASE_MAX + 1), [], none())).toMatchObject({ ok: false, caseFull: true });
    const full = spelt(...many(GROUPS_PER_ACCOUNT_MAX));
    expect(groupsToStore(["One more"], [], full).ok).toBe(false);
    expect(groupsToStore(["group 1"], [], full).ok).toBe(true);
    // Groups on cases a colleague doesn't see count all the same, and one of them is no new group.
    const half = accountGroups(many(GROUPS_PER_ACCOUNT_MAX).map((n) => ({ tags: [n] })), () => false);
    expect(groupsToStore(["One more"], [], half).ok).toBe(false);
    expect(groupsToStore(["Group 1"], [], half).ok).toBe(true);
  });

  it("lets a case saved before the limits keep what it holds", () => {
    const held = [...many(GROUPS_PER_CASE_MAX + 2), "y".repeat(90)];
    expect(groupsToStore(held, held, none())).toEqual({ ok: true, groups: held });
  });

  it("cuts an imported file's groups to fit", () => {
    const got = importedGroups(["z".repeat(90), ...many(GROUPS_PER_CASE_MAX + 5)], none());
    expect(got).toHaveLength(GROUPS_PER_CASE_MAX);
    expect(got[0]).toHaveLength(GROUP_NAME_MAX);
  });
});
