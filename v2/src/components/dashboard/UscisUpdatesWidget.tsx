"use client";

/**
 * For a firm: the cases USCIS updated, newest first, and the ones quiet for longer than usual, a list to work from.
 * Only cases with a USCIS account the firm saved or a client chose to show (convex/firmUpdates.ts). Nothing is drawn
 * while there's none. It never says a day the next update will come.
 */
import type { ReactNode } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { CaseWho, hasWho } from "@/components/cases/CaseWho";
import { PagedList } from "@/components/ui/paged-list";
import { useNearestUpdates } from "@/hooks/useNearestUpdates";
import { readerToday } from "@/lib/readerToday";
import { caseListHref } from "@/lib/cases/caseListAddress";
import { casePathFor } from "@/lib/notificationPath";
import { groupWords } from "@/lib/updateGroups";
import { quietCases, waitingSince } from "@/lib/uscis/quietCases";
import { caseTitle, type CaseNameParts } from "@convex/lib/caseLabel";
import { shortDate } from "@convex/lib/months";
import { WIDGET_LIST, WidgetHeader, WidgetLink, WidgetRow } from "./widget-primitives";

/** How many of the newest updates show before the list's own page holds the rest. */
const SHOWN = 5;

export default function UscisUpdatesWidget(): ReactNode {
  const last = useQuery(api.firmUpdates.lastUpdatesForFirm);
  const cases = useQuery(api.cases.list, last?.length ? {} : "skip");
  const rows = (cases ?? []) as unknown as (Record<string, unknown> & { _id: string })[];
  const waiting = last ? waitingSince(rows, last, readerToday()) : [];
  const { found, failed } = useNearestUpdates(waiting.map((w) => w.query));
  if (!last || !cases) return null;
  const byId = new Map(rows.map((c) => [c._id, c] as const));
  const updated = last.filter((u) => u.lastOn && byId.has(u.caseId));
  if (updated.length === 0) return null;
  const quiet = quietCases(waiting, found);
  const title = (id: string) => caseTitle(byId.get(id) as never);
  const who = (id: string) => {
    const c = byId.get(id) as CaseNameParts;
    return hasWho(c) ? <CaseWho c={c} /> : null;
  };
  return (
    <>
      <section aria-labelledby="uscis-updated-title">
        <WidgetHeader
          id="uscis-updated-title"
          title="USCIS updated these cases"
          action={<WidgetLink href={caseListHref({ sortBy: "uscisUpdate", sortOrder: "desc" })}>All cases by update</WidgetLink>}
        />
        <ul className={WIDGET_LIST}>
          {updated.slice(0, SHOWN).map((u) => (
            <li key={u.caseId}>
              <WidgetRow
                href={casePathFor({ caseId: u.caseId, opensAt: "updates" })}
                title={title(u.caseId)}
                sub={who(u.caseId)}
                aside={shortDate(u.lastOn!) ?? u.lastOn}
                asideDetail={[u.silent ? "Silent update" : null, u.from === "client" ? "Shown by client" : null].filter(Boolean).join(", ") || undefined}
                split
              />
            </li>
          ))}
        </ul>
      </section>{" "}
      {quiet.length > 0 || failed ? (
        <section aria-labelledby="uscis-quiet-title">
          <WidgetHeader id="uscis-quiet-title" title="Quiet longer than usual" count={quiet.length} />
          <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
            Only cases with a USCIS account saved or shown. Each has passed the time within which three in four people noted their next update.
          </p>{" "}
          {failed ? <p className="mb-3 text-sm font-semibold">{"Some figures couldn't be read, so this list may be short."}</p> : null}{" "}
          <PagedList
            listClassName={WIDGET_LIST}
            items={quiet}
            noun="cases"
            label="Quiet cases"
            render={(q) => (
              <li key={q.caseId}>
                <WidgetRow
                  href={casePathFor({ caseId: q.caseId, opensAt: "updates" })}
                  title={title(q.caseId)}
                  sub={who(q.caseId)}
                  detail={`Usually ${q.usual} days or fewer ${groupWords(q.group)}`.trim()}
                  aside={`${q.days} days`}
                  split
                />
              </li>
            )}
          />
        </section>
      ) : null}
    </>
  );
}
