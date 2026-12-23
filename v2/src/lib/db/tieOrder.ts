/**
 * What breaks a tie in a list of employers or law firms: a fixed order that says nothing about their names. Broken by the
 * slug or the name, a masked row would sit where its real name sorts. The rows are stored in name order, so the row number
 * is spread out first; the row number itself keeps the order the same on every page.
 */
export const namelessTie = (alias: string): string => `(${alias}.rowid * 7919) % 1000003, ${alias}.rowid`;
