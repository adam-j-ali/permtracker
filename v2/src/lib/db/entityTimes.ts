import "server-only";

import { cache } from "react";

import { one } from "./client";
import { tableColumns } from "./tableColumns";
import type { EntityKind } from "@/lib/entityPayload";
import { parseTimesDoc, waitFigure, type EntityTimes, type TimesDoc } from "@/lib/entityTimes";

/**
 * One entity page's 12-month waits and the window they cover (src/lib/entityTimes.ts says what they are). Two key reads,
 * nothing scanned: the page's own row of perm_entities and one perm_docs row. Until the nightly build first adds the
 * columns, the page reads none (null), so a page never fails on a column that isn't there yet. A failed read throws;
 * the pages catch it with softFail, since they can live without these figures.
 */

const COLUMNS = ["perm_12m_n", "perm_12m_p25", "perm_12m_p50", "perm_12m_p75", "pwd_12m_n", "pwd_12m_p25", "pwd_12m_p50", "pwd_12m_p75"] as const;

type Row = Record<(typeof COLUMNS)[number], unknown>;

export const getEntityTimes = cache(async (kind: EntityKind, slug: string): Promise<EntityTimes | null> => {
  const have = await tableColumns("perm_entities");
  if (!COLUMNS.every((c) => have.has(c))) return null;
  const r = await one<Row>(`SELECT ${COLUMNS.join(", ")} FROM perm_entities WHERE kind = ? AND slug = ?`, [kind, slug]);
  if (!r) return null;
  return {
    perm: waitFigure(r.perm_12m_n, r.perm_12m_p25, r.perm_12m_p50, r.perm_12m_p75),
    pwd: waitFigure(r.pwd_12m_n, r.pwd_12m_p25, r.pwd_12m_p50, r.pwd_12m_p75),
  };
});

export const getTimesDoc = cache(async (): Promise<TimesDoc | null> => {
  const r = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'entity_times'");
  return parseTimesDoc(r?.json ?? null);
});
