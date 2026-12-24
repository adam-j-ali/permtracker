import "server-only";

import { EMBED_ALL_DAILY_LIVE, EMBED_SITE_DAILY_LIVE } from "@/lib/embeds";
import { lookupCase, normaliseLookupCaseNumber } from "./caseLookup";
import { askDol, discoverCaseOutcome, underDailyBudget } from "./caseDiscovery";
import { exec, one } from "./client";
import type { FlagProgram } from "./flagCases";
import { lca } from "./lcaCases";
import { pwd } from "./pwdCases";
import { seasonal } from "./seasonalCases";
import { isUnsettledMiss } from "@/lib/dolMiss";
import { softFail } from "@/lib/softRead";
import { statusDates } from "@/lib/statusDates";
import { seenInStatusSince } from "@/lib/statusHistory";
import { decisionStands, sameDecision } from "@/lib/statusTone";
import { getStatusHistory } from "./statusHistory";

/**
 * The lookup behind `/embed/case-status`: ask DOL live, under a cap, and fall
 * back to our own stored record.
 *
 * WHY IT ASKS LIVE EVEN FOR A CASE WE HOLD. A site that embeds a lookup is
 * vouching for the answer on its own page, and our stored status is up to a
 * day old (the sweep re-reads every pending case nightly). So an embedded
 * lookup reads DOL's status right now, while this site's own lookup keeps
 * asking DOL only on a miss.
 *
 * WHAT A LIVE ANSWER NEVER DOES: overwrite a stored row. The nightly sweep
 * turns a status difference into an event, and that event is what sends case
 * alerts and feeds the RFI funnel. A lookup that wrote the new status first
 * would leave the sweep nothing to notice. A case we do NOT hold goes through
 * the ordinary discovery path instead, which records it (INSERT OR IGNORE)
 * so the sweep owns it from tomorrow, exactly as a lookup on this site does.
 *
 * THREE CAPS, cheapest first: this site's embeds per day, all embeds per day,
 * then the site-wide discovery budget every live ask already charges. The
 * first two share one `perm_docs` row per UTC day (`embed_live_<date>`, a JSON
 * map of site to count), so a caller inventing site names cannot grow the
 * table, and the all-sites count is charged before a site's own entry is
 * written, so the map holds at most EMBED_ALL_DAILY_LIVE entries. Any failure
 * of the counters falls back to the stored record: no counter, no live ask.
 */

export type EmbedProgram = "perm" | "pwd" | "lca" | "seasonal";

export interface EmbedCaseAnswer {
  caseNumber: string;
  program: EmbedProgram;
  /** False when neither DOL (if asked) nor our record knows the number. */
  found: boolean;
  status: string | null;
  filingDate: string | null;
  decisionDate: string | null;
  /** A decided case DOL hasn't dated: the day our check first saw it in this status. */
  seenDecidedOn?: string | null;
  employerName: string | null;
  jobTitle: string | null;
  /** "dol-now": read from DOL during this request. "stored": our record. */
  source: "dol-now" | "stored" | null;
  /** When the status shown was read (ISO). */
  checkedAt: string | null;
  /** This site's (or every site's) live checks for today were used up. */
  capped: boolean;
  /**
   * DOL was asked and did not answer in time (or errored), so the answer is
   * our stored record, or nothing. Said on the embed, never shown as "no record".
   */
  dolUnavailable?: boolean;
  /** Our own records couldn't be read, so nothing found here says nothing about whether the case exists. */
  recordsUnread?: boolean;
}

const FLAG: Record<"pwd" | "lca" | "seasonal", FlagProgram> = { pwd, lca, seasonal };

/** Which program a typed number belongs to. P- and I- first: the PERM shape accepts any letter. */
export function embedProgramOf(input: string): { program: EmbedProgram; caseNumber: string } | null {
  const p = pwd.normalise(input);
  if (p) return { program: "pwd", caseNumber: p };
  const l = lca.normalise(input);
  if (l) return { program: "lca", caseNumber: l };
  // H-2A, H-2B and H-2B wage numbers, before the PERM shape claims them.
  const s = seasonal.normalise(input);
  if (s) return { program: "seasonal", caseNumber: s };
  const g = normaliseLookupCaseNumber(input);
  return g ? { program: "perm", caseNumber: g } : null;
}

/**
 * Add one to `field` of the JSON map in `perm_docs[key]` and return the new
 * count (MAX_SAFE_INTEGER when it can't be read back, so a caller treats an
 * unreadable counter as spent). Shared with the API's live-lookup ceiling
 * (src/lib/api/live.ts).
 */
export async function bumpDocCount(key: string, field: string, now: Date, by = 1): Promise<number> {
  const path = `$."${field}"`;
  await exec(
    `INSERT INTO perm_docs (key, json, computed_at) VALUES (?, json_set('{}', ?, ?), ?)
     ON CONFLICT(key) DO UPDATE SET
       json = json_set(json, ?, COALESCE(json_extract(json, ?), 0) + ?),
       computed_at = excluded.computed_at`,
    [key, path, by, now.getTime(), path, path, by],
  );
  const row = await one<{ n: number | string | null }>(
    `SELECT json_extract(json, ?) AS n FROM perm_docs WHERE key = ?`,
    [path, key],
  );
  const n = Number(row?.n);
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
}

/**
 * Count one live ask for `site` and say whether it may go ahead: "ok",
 * "capped" (a cap is spent), or "error" (the counter could not be written, so
 * nothing is asked; the answer is the stored record either way).
 * Increment-then-check, like the discovery budget: refused attempts count.
 */
export async function chargeEmbedLive(site: string, now: Date): Promise<"ok" | "capped" | "error"> {
  if (!/^[a-z0-9.-]+$/.test(site) || site === "all") return "error";
  const key = `embed_live_${now.toISOString().slice(0, 10)}`;
  try {
    if ((await bumpDocCount(key, "all", now)) > EMBED_ALL_DAILY_LIVE) return "capped";
    return (await bumpDocCount(key, site, now)) <= EMBED_SITE_DAILY_LIVE ? "ok" : "capped";
  } catch (e) {
    console.error("[embedLookup] counter failed:", e);
    return "error";
  }
}

interface Stored {
  status: string;
  filingDate: string | null;
  decisionDate: string | null;
  seenDecidedOn?: string | null;
  employerName: string | null;
  jobTitle: string | null;
  checkedAt: string | null;
}

/** A PERM case's decision as our check first saw it, from its event log; the card can live without it. */
async function permSeen(cn: string, status: string): Promise<string | null> {
  const events = await getStatusHistory(cn).catch(softFail("embedLookup.getStatusHistory", []));
  return seenInStatusSince(events, status);
}

async function readStored(program: EmbedProgram, cn: string): Promise<Stored | null> {
  if (program === "perm") {
    const r = await lookupCase(cn, { discover: false });
    if (r?.live) {
      const own = decisionStands(r.live.status, r.decided?.status) ? (r.decided?.decisionDate ?? null) : null;
      return {
        status: r.live.status,
        filingDate: r.live.filingDate,
        decisionDate: own,
        ...(r.live.isFinal && !own ? { seenDecidedOn: await permSeen(cn, r.live.status) } : {}),
        employerName: r.live.employerName ?? r.decided?.employerName ?? null,
        jobTitle: r.live.jobTitle ?? r.decided?.jobTitle ?? null,
        checkedAt: r.live.lastCheckedAt,
      };
    }
    if (r?.decided) {
      return {
        status: r.decided.status,
        filingDate: r.decided.receivedDate,
        decisionDate: r.decided.decisionDate,
        employerName: r.decided.employerName,
        jobTitle: r.decided.jobTitle,
        checkedAt: null,
      };
    }
    return null;
  }
  const flag = FLAG[program];
  const live = await flag.lookup(cn, { discover: false });
  if (live) {
    // DOL's own day comes with its file, the page's rule: only while the decision it records still stands.
    const filed = live.isFinal ? await flag.lookupDisclosed(cn).catch(softFail("embedLookup.lookupDisclosed", null)) : null;
    const own = decisionStands(live.status, filed?.status) ? (filed?.decisionDate ?? null) : null;
    return {
      status: live.status,
      filingDate: live.filingDate,
      decisionDate: own,
      ...(live.isFinal && !own ? { seenDecidedOn: statusDates(live).since } : {}),
      employerName: live.employerName,
      jobTitle: live.jobTitle,
      checkedAt: live.lastCheckedAt,
    };
  }
  const dec = await flag.lookupDisclosed(cn);
  return dec
    ? {
        status: dec.status,
        filingDate: dec.receivedDate,
        decisionDate: dec.decisionDate,
        employerName: dec.employerName,
        jobTitle: dec.jobTitle,
        checkedAt: null,
      }
    : null;
}

export async function lookupForEmbed(
  input: string,
  site: string,
  now: Date = new Date(),
  f: typeof fetch = fetch,
): Promise<EmbedCaseAnswer | null> {
  const which = embedProgramOf(input);
  if (!which) return null;
  const { program, caseNumber } = which;
  const base = { caseNumber, program };

  let recordsUnread = false;
  const stored = await readStored(program, caseNumber).catch((e) => {
    console.error("[embedLookup] stored read failed:", e);
    recordsUnread = true;
    return null;
  });
  const fromStored = (capped: boolean, dolUnavailable = false): EmbedCaseAnswer =>
    stored
      ? { ...base, found: true, ...stored, source: "stored", capped, dolUnavailable }
      : { ...base, found: false, status: null, filingDate: null, decisionDate: null, employerName: null, jobTitle: null, source: null, checkedAt: null, capped, dolUnavailable, ...(recordsUnread ? { recordsUnread } : {}) };

  const charge = await chargeEmbedLive(site, now);
  // A budget that couldn't be counted (a write refused) means DOL wasn't asked: say so, never "DOL has no record".
  if (charge !== "ok") return fromStored(charge === "capped", charge === "error");

  if (stored) {
    // A case we hold: read DOL's status now, charge the site-wide budget,
    // and write nothing (see the header).
    const prefix = program === "perm" ? undefined : FLAG[program].config.budgetPrefix;
    const allowed = await underDailyBudget(now, prefix).catch(softFail("embedLookup.underDailyBudget", false));
    const answer = allowed ? await askDol(caseNumber, f) : null;
    if (!answer || answer.kind !== "found") return fromStored(false, answer?.kind === "unavailable");
    const rec = answer.rec;
    // Both days belong to the status we hold, so a status DOL has moved to since takes neither unless that decision stands.
    return {
      ...base,
      found: true,
      status: rec.caseStatus,
      filingDate: stored.filingDate,
      decisionDate: decisionStands(rec.caseStatus, stored.status) ? stored.decisionDate : null,
      ...(sameDecision(rec.caseStatus, stored.status) && stored.seenDecidedOn ? { seenDecidedOn: stored.seenDecidedOn } : {}),
      employerName: rec.employerName ?? stored.employerName,
      jobTitle: rec.jobTitle ?? stored.jobTitle,
      source: "dol-now",
      checkedAt: now.toISOString(),
      capped: false,
    };
  }

  // A case we don't hold: the ordinary discovery path, which charges the
  // site-wide budget, asks DOL, and records a hit.
  const outcome =
    program === "perm"
      ? await discoverCaseOutcome(caseNumber, f, now)
          .then((o) => ({ found: o.found, miss: o.miss }))
          .catch(() => ({ found: null, miss: "unavailable" as const }))
      : await FLAG[program].discoverOutcome(caseNumber, f, now)
          .then((o) => ({ found: o.row, miss: o.miss }))
          .catch(() => ({ found: null, miss: "unavailable" as const }));
  const found = outcome.found;
  if (!found) return fromStored(false, isUnsettledMiss(outcome.miss));
  return {
    ...base,
    found: true,
    status: found.status,
    filingDate: found.filingDate,
    decisionDate: null,
    employerName: found.employerName,
    jobTitle: found.jobTitle,
    source: "dol-now",
    checkedAt: found.lastCheckedAt,
    capped: false,
  };
}
