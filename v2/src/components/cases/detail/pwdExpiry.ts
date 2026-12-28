import { buildDeadlineInput, extractActiveDeadlines, isDeadlineActive, type LooseDeadlineCaseData } from "@/lib/perm";
import { daysBetween } from "@convex/lib/time";
import { readerToday } from "@/lib/readerToday";

/** How near its end a wage determination is said to be near it. */
const SOON_DAYS = 30;

/**
 * The days until a case's wage determination expires (below zero once it has), and the ink its day is written in: a
 * warning only while the expiry still limits the case (until the ETA 9089 is filed, or recruitment begins inside it),
 * near its end or past it. Null with no day saved.
 */
export function pwdExpiry(caseData: LooseDeadlineCaseData & { pwdExpirationDate?: string | null }): { days: number; ink: "late" | "soon" | null } | null {
  if (!caseData.pwdExpirationDate) return null;
  const input = buildDeadlineInput(caseData);
  // The central list's own count, so this matches the dashboard to the day; the day's own once the list drops it.
  const listed = extractActiveDeadlines(input).find((d) => d.type === "pwd_expiration");
  const days = listed?.daysUntil ?? daysBetween(readerToday(), caseData.pwdExpirationDate);
  const matters = isDeadlineActive("pwd_expiration", input).isActive;
  return { days, ink: !matters || days > SOON_DAYS ? null : days < 0 ? "late" : "soon" };
}
