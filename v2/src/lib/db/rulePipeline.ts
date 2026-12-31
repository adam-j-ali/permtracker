import "server-only";

import { cache } from "react";

import type { RuleRecord, RuleStepEvent, RuleStepKind } from "@convex/lib/ruleSteps";
import { RULE_STEP_KINDS, shownInPipeline } from "@convex/lib/ruleSteps";

import { rows } from "./client";
import { nonBlankString } from "@convex/lib/readValues";

/**
 * The rules on their way, as `scripts/ingest_rule_pipeline.py` keeps them:
 * the Unified Agenda's listing, OIRA's review dates and decision, the public
 * inspection filing, the proposal and the final rule from the Register, by RIN.
 *
 * A failed read THROWS, so the page keeps its last good render rather than
 * printing "nothing is in review" over a read that never happened. The one
 * exception is a table that doesn't exist yet (before the ingest's first run),
 * which is an honest empty answer.
 */

export interface DbRule {
  rin: string;
  agency: string | null;
  title: string | null;
  p_stage: string | null;
  p_received: string | null;
  p_completed: string | null;
  p_decision: string | null;
  f_stage: string | null;
  f_received: string | null;
  f_completed: string | null;
  f_decision: string | null;
  major: string | null;
  pi_document: string | null;
  pi_type: string | null;
  pi_filed: string | null;
  pi_scheduled: string | null;
  pi_url: string | null;
  proposed_document: string | null;
  proposed_published: string | null;
  proposed_url: string | null;
  proposed_citation: string | null;
  comments_close: string | null;
  final_document: string | null;
  final_published: string | null;
  final_url: string | null;
  final_citation: string | null;
  effective_on: string | null;
  // The agenda's columns; absent on a table from before the agenda was read.
  a_pub_id?: string | null;
  a_edition?: string | null;
  a_published?: string | null;
  a_agency?: string | null;
  a_stage?: string | null;
  a_priority?: string | null;
  a_next_action?: string | null;
  a_next_date?: string | null;
  a_abstract?: string | null;
  a_url?: string | null;
  a_listed?: string | null;
}

interface DbEvent {
  rin: string;
  kind: string;
  on_date: string;
  detail: string | null;
}

function noTable(err: unknown): boolean {
  return /no such table/i.test(String((err as { message?: unknown })?.message ?? err));
}

/** Edition ids sort as numbers: 202510, and the single 2012 edition as 201200. */
function pubKey(pub: string | null): number {
  const d = (pub ?? "").replace(/\D/g, "");
  return d ? Number(d.padEnd(6, "0")) : 0;
}

function toRecord(r: DbRule, newestPub: number): RuleRecord {
  const aPubId = nonBlankString(r.a_pub_id);
  return {
    rin: r.rin,
    agency: nonBlankString(r.agency),
    title: nonBlankString(r.title),
    pStage: nonBlankString(r.p_stage),
    pReceived: nonBlankString(r.p_received),
    pCompleted: nonBlankString(r.p_completed),
    pDecision: nonBlankString(r.p_decision),
    fStage: nonBlankString(r.f_stage),
    fReceived: nonBlankString(r.f_received),
    fCompleted: nonBlankString(r.f_completed),
    fDecision: nonBlankString(r.f_decision),
    major: nonBlankString(r.major),
    piDocument: nonBlankString(r.pi_document),
    piType: nonBlankString(r.pi_type),
    piFiled: nonBlankString(r.pi_filed),
    piScheduled: nonBlankString(r.pi_scheduled),
    piUrl: nonBlankString(r.pi_url),
    proposedDocument: nonBlankString(r.proposed_document),
    proposedPublished: nonBlankString(r.proposed_published),
    proposedUrl: nonBlankString(r.proposed_url),
    proposedCitation: nonBlankString(r.proposed_citation),
    commentsClose: nonBlankString(r.comments_close),
    finalDocument: nonBlankString(r.final_document),
    finalPublished: nonBlankString(r.final_published),
    finalUrl: nonBlankString(r.final_url),
    finalCitation: nonBlankString(r.final_citation),
    effectiveOn: nonBlankString(r.effective_on),
    aPubId,
    aEdition: nonBlankString(r.a_edition),
    aPublished: nonBlankString(r.a_published),
    aAgency: nonBlankString(r.a_agency),
    aStage: nonBlankString(r.a_stage),
    aPriority: nonBlankString(r.a_priority),
    aNextAction: nonBlankString(r.a_next_action),
    aNextDate: nonBlankString(r.a_next_date),
    aAbstract: nonBlankString(r.a_abstract),
    aUrl: nonBlankString(r.a_url),
    aListed: nonBlankString(r.a_listed),
    aOnCurrent: aPubId ? pubKey(aPubId) >= newestPub : undefined,
  };
}

/** Every rule, and its records read as the page needs them. Exported for the test. */
export function toRecords(list: DbRule[]): RuleRecord[] {
  const newestPub = Math.max(0, ...list.map((r) => pubKey(nonBlankString(r.a_pub_id))));
  return list.map((r) => toRecord(r, newestPub));
}

/**
 * One card per rule: two agencies that issue a rule together (the H-2B cap increase, DHS and DOL) each give it their
 * own number, so the watch holds it twice. Rows naming the same Federal Register document are one rule: the record
 * with the most of its own steps stands, the other fills what it lacks, and both agencies and numbers are named.
 */
export function joinJointRules(rules: readonly RuleRecord[]): RuleRecord[] {
  const known = (r: RuleRecord) => Object.values(r).filter((v) => v !== null && v !== undefined).length;
  const out: RuleRecord[] = [];
  const at = new Map<string, number>();
  for (const rule of rules) {
    const docs = [rule.finalDocument, rule.proposedDocument, rule.piDocument].filter((d): d is string => !!d);
    const seen = docs.map((d) => at.get(d)).find((i) => i !== undefined);
    if (seen === undefined) {
      docs.forEach((d) => at.set(d, out.length));
      out.push(rule);
      continue;
    }
    const other = out[seen]!;
    const [main, extra] = known(rule) > known(other) ? [rule, other] : [other, rule];
    const filled = Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== null && v !== undefined));
    const own = Object.fromEntries(Object.entries(main).filter(([, v]) => v !== null && v !== undefined));
    const agencies = [...new Set([main.agency, extra.agency].filter((a): a is string => !!a))];
    out[seen] = {
      ...main,
      ...filled,
      ...own,
      agency: agencies.length ? agencies.join(" and ") : null,
      alsoRins: [...(main.alsoRins ?? []), ...(extra.alsoRins ?? []), extra.rin],
    };
    docs.forEach((d) => at.set(d, seen));
  }
  return out;
}

export interface RulePipeline {
  rules: RuleRecord[];
  /** Every recorded step, newest first. */
  events: RuleStepEvent[];
}

/**
 * Every rule followed (a few dozen: the rules from these agencies that OIRA
 * reviews or the agenda lists), and their steps. A rule whose final rule came
 * out more than FINAL_SHOWN_DAYS ago has finished its way and is left off
 * (it's in the Register list below on the page), unless an agenda dated after
 * that final rule still lists it on its way; `shownInPipeline` decides.
 */
export const FINAL_SHOWN_DAYS = 90;

// Rows the page may show: the database leaves off finished rules unless an
// agenda came after their final rule; `shownInPipeline` decides the rest.
const RULES_SQL =
  "SELECT * FROM rule_pipeline WHERE final_published IS NULL OR final_published >= ? OR a_published > final_published " +
  "ORDER BY rin LIMIT 400";
// The same before the ingest has added the agenda's columns.
const RULES_SQL_BEFORE_AGENDA =
  "SELECT * FROM rule_pipeline WHERE final_published IS NULL OR final_published >= ? ORDER BY rin LIMIT 400";

function noAgendaColumn(err: unknown): boolean {
  return /no such column:\s*a_/i.test(String((err as { message?: unknown })?.message ?? err));
}

export async function getRulePipeline(today: string): Promise<RulePipeline> {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - FINAL_SHOWN_DAYS);
  const finishedBefore = d.toISOString().slice(0, 10);
  try {
    const [ruleRows, eventRows] = await Promise.all([
      rows<DbRule>(RULES_SQL, [finishedBefore]).catch((err: unknown) => {
        if (noAgendaColumn(err)) return rows<DbRule>(RULES_SQL_BEFORE_AGENDA, [finishedBefore]);
        throw err;
      }),
      rows<DbEvent>(
        "SELECT rin, kind, on_date, detail FROM rule_pipeline_events ORDER BY on_date DESC LIMIT 1000",
      ),
    ]);
    const kinds = new Set<string>(RULE_STEP_KINDS);
    return {
      rules: joinJointRules(toRecords(ruleRows).filter((r) => shownInPipeline(r, today, FINAL_SHOWN_DAYS))),
      events: eventRows
        .filter((e) => kinds.has(e.kind) && typeof e.on_date === "string")
        .map((e) => ({ rin: e.rin, kind: e.kind as RuleStepKind, onDate: e.on_date, detail: nonBlankString(e.detail) })),
    };
  } catch (err) {
    if (noTable(err)) return { rules: [], events: [] };
    throw err;
  }
}

/**
 * The named rules, by RIN, for an article that follows one rule (`RuleStatus`, `RuleCompare`). A
 * RIN the rule watch doesn't hold is simply absent from the map, so the caller can say so. The
 * agenda's newest edition is read too, so an agenda-only note reads the same as on the policy page.
 */
export const getRules = cache(async (rinsKey: string): Promise<Map<string, RuleRecord>> => {
  const rins = rinsKey.split(",").filter(Boolean);
  if (rins.length === 0) return new Map();
  const marks = rins.map(() => "?").join(", ");
  try {
    const [ruleRows, newest] = await Promise.all([
      rows<DbRule>(`SELECT * FROM rule_pipeline WHERE rin IN (${marks})`, rins),
      rows<{ p: string | null }>("SELECT MAX(a_pub_id) AS p FROM rule_pipeline").catch((err: unknown) => {
        if (noAgendaColumn(err)) return [{ p: null }];
        throw err;
      }),
    ]);
    const newestPub = pubKey(nonBlankString(newest[0]?.p));
    return new Map(ruleRows.map((r) => [r.rin, toRecord(r, newestPub)]));
  } catch (err) {
    if (noTable(err)) return new Map();
    throw err;
  }
});

/** The same, from a list: React's cache keys on its argument by identity, so the list goes in as one string. */
export function readRules(rins: readonly string[]): Promise<Map<string, RuleRecord>> {
  return getRules([...rins].sort().join(","));
}
