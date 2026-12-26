import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import type { DolPosition } from "@/lib/db/dolPosition";
import { longDate } from "@convex/lib/months";
import type { AuthFigure } from "./AuthSplit";

/** Where DOL is, as the sign-in and sign-up pages print it. A figure nobody published is left out, never a dash. */
export function dolFigures(where: DolPosition): AuthFigure[] {
  return [
    { label: "Deciding cases filed", value: where.month ? formatMonth(where.month) : null },
    { label: where.dolAsOf ? `DOL's average to a determination, as of ${formatAsOf(where.dolAsOf)}` : "DOL's average to a determination", value: where.averageDays !== null ? `${where.averageDays} days` : null },
    { label: "Wage requests pending", value: where.pwdPending !== null ? where.pwdPending.toLocaleString("en-US") : null },
  ].filter((f): f is AuthFigure => Boolean(f.value));
}

/** Whose day the figures carry: our own check's, else DOL's table's. */
export function dolFiguresTitle(where: DolPosition): string {
  return `Where DOL is${where.checkedOn ? `, by our check on ${longDate(where.checkedOn)}` : where.dolAsOf ? `, as of ${formatAsOf(where.dolAsOf)}` : ""}`;
}
