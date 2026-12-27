import type { DeadlineItem } from "@convex/lib/dashboardTypes";

/**
 * A case's deadlines that fall on one day, as one: a wage determination that expires closes the ETA 9089 window the same
 * day, and a board that counted both called one missed case two late deadlines. The rows keep their order, and what's
 * due reads together: "PWD expiration and ETA 9089 filing window closes".
 */
export function oneRowADay(items: readonly DeadlineItem[]): DeadlineItem[] {
  const rows = new Map<string, { first: DeadlineItem; labels: string[] }>();
  for (const d of items) {
    const key = `${d.caseId}|${d.dueDate}`;
    const row = rows.get(key);
    if (!row) rows.set(key, { first: d, labels: [d.label] });
    else if (!row.labels.includes(d.label)) row.labels.push(d.label);
  }
  return [...rows.values()].map(({ first, labels }) => (labels.length === 1 ? first : { ...first, label: `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}` }));
}
