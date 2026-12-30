"use client";

import { useEffect, useState } from "react";

import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { stepFiguresQuery } from "@/lib/stepFiguresRequest";
import { dataFetch } from "@/lib/net/dataFetch";

/** The requests on their way, so a case page's many cards asking the same thing at once send it once. */
const asking = new Map<string, Promise<StepFiguresPayload>>();

function readStepFigures(query: string): Promise<StepFiguresPayload> {
  const running = asking.get(query);
  if (running) return running;
  const sent = fetchStepFigures(query).finally(() => asking.delete(query));
  asking.set(query, sent);
  return sent;
}

/** One request's figures, whole: a field picked by hand here was one a reader never got (the card in the mail and the
 * H-1B waits went missing that way). `query` is stepFiguresQuery's answer as the address carries it. */
async function fetchStepFigures(query: string): Promise<StepFiguresPayload> {
  const r = await dataFetch(query ? `/api/step-estimates?${query}` : "/api/step-estimates");
  if (!r.ok) throw new Error(`step estimates ${r.status}`);
  const { ok: _ok, ...body } = (await r.json()) as Partial<StepFiguresPayload> & { ok?: unknown };
  if (!body.steps?.i485 || !body.steps.ead) throw new Error("step estimates: no figures");
  return { ...body, steps: body.steps, unreadable: body.unreadable ?? [] };
}

/** What a case asks the route for, as its address carries it. */
const queryOf = (office: unknown, basis: unknown, other?: OtherFormRow): string =>
  new URLSearchParams(stepFiguresQuery(office, basis, other) as Record<string, string>).toString();

/** What says which other form a case is on. */
interface OtherFormRow {
  otherForm?: unknown;
  otherClass?: unknown;
}

/**
 * The green card steps' figures (/api/step-estimates: USCIS's posted time, our count, people's reports), which take no
 * case data, so a case's dates stay in the page. Read once a component asks (`enabled`); `failed` when they couldn't be.
 * Shared by the green card tab's card and the road's line under a pending I-485.
 */
/** The figures, with the case's field office's own when `office` names one (its USCIS code: no date leaves the page). */
export function useStepFigures(
  enabled = true,
  office?: string | null,
  /** The case's basis: a family case is dated from family reports, one with no reports held (asylum, TPS...) from none. */
  basis?: unknown,
  /** The case, for which other form it's on (basis "other"). */
  other?: OtherFormRow,
): { figures: StepFiguresPayload | null; failed: boolean; /** Asked for and not answered yet: what they draw keeps its place. */ pending: boolean } {
  // The one rule for what a case asks for (stepFiguresQuery), which the Monday email reads too.
  const asked = queryOf(office, basis, other);
  const [figures, setFigures] = useState<StepFiguresPayload | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    readStepFigures(asked)
      .then((body) => {
        if (live) setFigures(body);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [enabled, asked]);

  return { figures, failed, pending: enabled && !figures && !failed };
}

interface FiguresRow extends OtherFormRow {
  i485FieldOffice?: unknown;
  caseBasis?: unknown;
}

/**
 * The figures for a list of cases, each distinct request read once however many cases ask for it. Returns the figures a
 * case is dated from: null until they're in, or when they couldn't be read.
 */
export function useStepFiguresFor(rows: readonly FiguresRow[]): (c: FiguresRow) => StepFiguresPayload | null {
  const wanted = [...new Set(rows.map((c) => queryOf(c.i485FieldOffice, c.caseBasis, c)))].sort().join("|");
  const [read, setRead] = useState<Readonly<Record<string, StepFiguresPayload>>>({});
  const any = rows.length > 0;
  useEffect(() => {
    if (!any) return;
    let live = true;
    for (const q of wanted.split("|")) {
      readStepFigures(q)
        .then((body) => {
          if (live) setRead((r) => ({ ...r, [q]: body }));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [any, wanted]);
  return (c) => read[queryOf(c.i485FieldOffice, c.caseBasis, c)] ?? null;
}
