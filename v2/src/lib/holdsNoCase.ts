/**
 * An account with no case of any kind, closed ones included, by the dashboard's own counts (dashboard.getSummary);
 * false until they're read. Such an account sees what each page will hold and one way to start, never a row of zeros or
 * filters with nothing to filter.
 */
export function holdsNoCase(summary: Readonly<Record<string, { count: number } | undefined>> | undefined): boolean {
  return summary !== undefined && Object.values(summary).every((part) => part === undefined || part.count === 0);
}
