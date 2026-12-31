/**
 * The line in front of a filing month, for its page's picture: the months from the one DOL is working up to it, and
 * what's left of the older ones. `ahead` is every case filed before the month that still waits, so the heading's count
 * is the sum of the columns before the last.
 */
export function monthLineAhead(months: readonly { month: string; pending: number }[], dolMonth: string, month: string) {
  const sum = (list: readonly { pending: number }[]) => list.reduce((n, m) => n + m.pending, 0);
  return {
    earlier: sum(months.filter((m) => m.month < dolMonth)),
    months: months
      .filter((m) => m.month >= dolMonth && m.month <= month)
      .map(({ month: key, pending }) => ({ month: key, pending }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    ahead: sum(months.filter((m) => m.month < month)),
  };
}
