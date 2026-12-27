/** What's stored for a step's comparison (src/lib/stepPeers.ts), checked before a page reads it. */
import { addDaysToISO } from "@convex/lib/dateValidation";

import type { PremiumSpeedDoc } from "./premiumSpeed";
import { MARKS, type DolWaits, type PeerCell, type RecruitmentWaits, type StepPeersPayload } from "./stepPeers";

export type { StepPeersPayload } from "./stepPeers";

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const counts = (v: unknown): v is number[] => Array.isArray(v) && v.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0);

function parsed(body: string | null | undefined): Record<string, unknown> | null {
  if (!body) return null;
  try {
    const d: unknown = JSON.parse(body);
    return record(d) ? d : null;
  } catch {
    return null;
  }
}

/** A window's groups, each cell with every mark; one that isn't whole is left out. */
function cellsOf(v: unknown): Record<string, PeerCell> {
  if (!record(v)) return {};
  return Object.fromEntries(
    Object.entries(v).flatMap(([key, c]) =>
      Array.isArray(c) && typeof c[0] === "number" && counts(c[1]) && c[1].length === MARKS.length ? [[key, [c[0], c[1], ...(counts(c[2]) ? [c[2]] : [])] as unknown as PeerCell]] : [],
    ),
  );
}

export function parsePeerSteps(body: string | null | undefined): Pick<StepPeersPayload, "today" | "steps"> | null {
  const d = parsed(body);
  if (!d || typeof d.today !== "string" || !record(d.steps)) return null;
  return {
    today: d.today,
    steps: Object.fromEntries(Object.entries(d.steps).map(([step, groups]) => [step, record(groups) ? Object.fromEntries(Object.entries(groups).map(([g, w]) => [g, cellsOf(w)])) : {}])),
  };
}

export function parseDolWaits(body: string | null | undefined): StepPeersPayload["dol"] {
  const d = parsed(body);
  const side = (v: unknown): DolWaits | null =>
    record(v) && typeof v.through === "string"
      ? {
          through: v.through,
          filed: cellsOf(v.filed),
          decided: cellsOf(v.decided),
          now: record(v.now) && typeof v.now.m === "string" && counts(v.now.bars) ? { m: v.now.m, bars: v.now.bars } : null,
        }
      : null;
  const perm = side(d?.perm);
  const pwd = side(d?.pwd);
  return perm && pwd ? { perm, pwd } : null;
}

/** Recruitment's groups; null until a build has written them, when the page says how the case's month went instead. */
export function parseRecruitmentWaits(body: string | null | undefined): RecruitmentWaits | null {
  const d = parsed(body);
  if (typeof d?.from !== "string" || typeof d.to !== "string" || !record(d.groups)) return null;
  const cells = cellsOf(d.groups);
  const groups = Object.fromEntries(
    Object.entries(d.groups).flatMap(([key, g]) => {
      const cell = cells[key];
      return cell && Array.isArray(g) && counts(g.slice(2, 4)) && g.length === 4 ? [[key, { cell: [cell[0], cell[1]] as const, certified: g[2] as number, denied: g[3] as number }]] : [];
    }),
  );
  return groups[""] ? { from: d.from, to: d.to, groups } : null;
}

/** The newest weeks the premium page draws. */
const PREMIUM_WEEKS = 4;

/** The 15-business-day premium I-140's newest weeks as one group, in business days from the day USCIS received it. */
export function premiumPeers(doc: PremiumSpeedDoc | null): StepPeersPayload["premium"] {
  const weeks = doc?.weeks.slice(-PREMIUM_WEEKS) ?? [];
  if (!doc || weeks.length === 0) return null;
  const byDay = Array.from({ length: doc.cap + 1 }, (_, d) => weeks.reduce((n, [, c]) => n + (c[d] ?? 0), 0));
  const total = byDay.reduce((a, n) => a + n, 0);
  if (total === 0) return null;
  const reach = (share: number): number => {
    let seen = 0;
    for (const [d, n] of byDay.entries()) {
      seen += n;
      if (n > 0 && seen * 100 >= share * total) return d;
    }
    return byDay.length - 1;
  };
  return { cell: [total, MARKS.map(reach)], from: weeks[0]![0], to: addDaysToISO(weeks[weeks.length - 1]![0], 6) };
}
