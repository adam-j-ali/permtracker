/**
 * A case's groups: names a firm gives a set of cases ("Acme's 2026 hires") to filter its list by. They're the case's
 * `tags`. A group's name is a client detail: it never leaves the account.
 *
 * Two names that differ only in letter case or spacing are one group, spelled as the account first wrote it. The sample
 * case's own tag is no group.
 *
 * @module
 */

export const GROUP_NAME_MAX = 40;
export const GROUPS_PER_CASE_MAX = 10;
export const GROUPS_PER_ACCOUNT_MAX = 100;

export interface GroupedCase {
  tags?: readonly string[];
  isSample?: boolean;
}

export const groupsOf = (c: GroupedCase): readonly string[] => (c.isSample === true ? [] : (c.tags ?? []));

const squeeze = (name: string): string => name.trim().replace(/\s+/g, " ");

/** What two spellings of one group share. */
export const groupKey = (name: string): string => squeeze(name).toLowerCase();

export const inGroup = (c: GroupedCase, name: string): boolean => groupsOf(c).some((g) => groupKey(g) === groupKey(name));

/** Each group of these cases with how many are in it, by name. */
export function groupCounts(cases: readonly GroupedCase[]): { name: string; count: number }[] {
  const found = new Map<string, { name: string; count: number }>();
  for (const c of cases) {
    for (const [key, name] of new Map(groupsOf(c).map((g) => [groupKey(g), g]))) {
      const held = found.get(key);
      if (held) held.count += 1;
      else found.set(key, { name, count: 1 });
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** What a name about to be stored is checked against (`groupsToStore`). */
export interface AccountGroups {
  /** The spelling of each group the person may see, by key. */
  spellings: Map<string, string>;
  /** Groups only on cases they don't see: they count toward the account's limit, and their names are never said. */
  unseen: Set<string>;
}

/** An account's groups as someone sees them: `sees` leaves a colleague without the holder's own-marked cases. */
export function accountGroups<C extends GroupedCase>(cases: readonly C[], sees: (c: C) => boolean = () => true): AccountGroups {
  const spellings = new Map(groupCounts(cases.filter(sees)).map((g) => [groupKey(g.name), g.name]));
  return { spellings, unseen: new Set(cases.flatMap(groupsOf).map(groupKey).filter((k) => !spellings.has(k))) };
}

export type GroupsChecked =
  | { ok: true; groups: string[] }
  /** `caseFull` says it's this one case that has no room; any other refusal is the name's or the account's. */
  | { ok: false; message: string; caseFull?: true };

/**
 * The groups a case is to hold, given what it holds now and the account's names. A name the case already holds stays
 * as it is, so a case saved before the limits still saves. A new one is squeezed, takes the account's spelling, and is
 * checked against the limits; `account` gains it when everything passes.
 */
export function groupsToStore(wanted: readonly string[], held: readonly string[], account: AccountGroups): GroupsChecked {
  const { spellings, unseen } = account;
  const groups = new Map<string, string>();
  const made = new Map<string, string>();
  let added = false;
  for (const asked of wanted) {
    const key = groupKey(asked);
    if (!key || groups.has(key)) continue;
    const kept = held.find((h) => groupKey(h) === key);
    if (kept !== undefined) {
      groups.set(key, kept);
      continue;
    }
    added = true;
    const known = spellings.get(key);
    const name = known ?? squeeze(asked);
    if (known === undefined) {
      if (name.length > GROUP_NAME_MAX) return { ok: false, message: `A group's name can be ${GROUP_NAME_MAX} characters at most.` };
      made.set(key, name);
    }
    groups.set(key, name);
  }
  if (added && groups.size > GROUPS_PER_CASE_MAX) return { ok: false, message: `A case can be in ${GROUPS_PER_CASE_MAX} groups at most.`, caseFull: true };
  const fresh = [...made.keys()].filter((key) => !unseen.has(key)).length;
  if (fresh > 0 && spellings.size + unseen.size + fresh > GROUPS_PER_ACCOUNT_MAX) {
    return { ok: false, message: `An account can have ${GROUPS_PER_ACCOUNT_MAX} groups at most. Use one you already have.` };
  }
  for (const [key, name] of made) {
    spellings.set(key, name);
    unseen.delete(key);
  }
  return { ok: true, groups: [...groups.values()] };
}

/** An imported file's groups: cut to fit rather than refused, so one long name doesn't stop a whole file. */
export function importedGroups(wanted: readonly string[], account: AccountGroups): string[] {
  let groups: string[] = [];
  for (const name of wanted) {
    const next = groupsToStore([...groups, squeeze(name).slice(0, GROUP_NAME_MAX).trim()], groups, account);
    if (next.ok) groups = next.groups;
  }
  return groups;
}
