/** One of a shared timeline's days. `after` names the days it can't come before. */
export interface OrderedDay<Id extends string> {
  id: Id;
  label: string;
  after: readonly string[];
}

/** The first day dated before one it follows, in the words the form shows, or null. ISO days, so text order is date order. */
export function firstOutOfOrder<Id extends string>(days: readonly OrderedDay<Id>[], t: Partial<Record<Id, string>>): { field: Id; message: string } | null {
  for (const d of days) {
    const on = t[d.id];
    if (on === undefined) continue;
    const before = days.find((x) => d.after.includes(x.id) && t[x.id] !== undefined && on < t[x.id]!);
    if (before) return { field: d.id, message: `These two dates are out of order: "${d.label}" is before "${before.label}".` };
  }
  return null;
}
