/**
 * What a firm keeps about its own work on a case: the groups it's in (groups.ts) and who each to-do is given to
 * (todos.ts). Taken off before a case is read by anything outside the account's own screens.
 */
export function withoutFirmDetails<T extends object>(c: T): T {
  const { tags: _groups, notes, ...rest } = c as T & { tags?: unknown; notes?: readonly { assignedTo?: unknown }[] };
  return { ...rest, ...(notes ? { notes: notes.map(({ assignedTo: _who, ...note }) => note) } : {}) } as T;
}
