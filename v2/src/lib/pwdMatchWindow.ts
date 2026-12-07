/**
 * Whether an issued wage request's answer offers to watch for the PERM case that may follow it. The match alerts
 * (convex/pipelineMatches.ts by email, convex/casePushAlerts.ts and convex/telegramAlerts.ts for the browser and
 * Telegram) keep looking until the wage determination expires; once a decided PERM names the request, the PERM is
 * known and there's nothing to look for. `expires` is null when the determination's day isn't known yet (DOL's
 * quarterly file trails the live record by months): a request issued that recently is still good.
 */
export function pwdMatchWindowOpen(a: {
  issued: boolean;
  permJob: boolean;
  expires: string | null;
  today: string;
  permsNaming: number;
}): boolean {
  if (!a.issued || !a.permJob || a.permsNaming > 0) return false;
  return a.expires === null || a.expires >= a.today;
}
