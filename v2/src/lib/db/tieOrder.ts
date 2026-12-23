/**
 * What breaks a tie in a list of employers or law firms: a fixed order, the same on every page, that isn't alphabetical.
 */
export const namelessTie = (alias: string): string => `(${alias}.rowid * 7919) % 1000003, ${alias}.rowid`;
