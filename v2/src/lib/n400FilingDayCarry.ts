/** The filing day the early filing calculator worked out, carried to the trips calculator in this tab only. */
import type { NaturalizationPath } from "@/lib/perm";
import { tabCarry } from "@/lib/tabCarry";

export const n400FilingDay = tabCarry<{ path: NaturalizationPath; day: string }>("n400-filing-day", (stored) => {
  const v = stored as { path?: unknown; day?: unknown } | null;
  return (v?.path === "five" || v?.path === "three") && typeof v.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.day)
    ? { path: v.path, day: v.day }
    : null;
});
