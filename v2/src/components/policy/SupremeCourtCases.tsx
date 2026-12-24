import { FoldCaret } from "@/components/data/Fold";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { COURT_LEAD, courtStage, isOpen, type CourtCase } from "@/lib/supremeCourt";

import { dayLabel } from "./format";

const LINK = "pol-link link";

function days(c: CourtCase, today: string): string {
  return [
    c.grantedOn ? `Taken ${dayLabel(c.grantedOn)}` : null,
    c.arguedOn ? `${c.arguedOn > today ? "to be argued" : "argued"} ${dayLabel(c.arguedOn)}` : null,
    c.decidedOn ? `decided ${dayLabel(c.decidedOn)}` : null,
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/^./, (m) => m.toUpperCase());
}

/** What a case is about, in the Court's own words and short enough for its row: a name in initials doesn't say. */
export function courtAbout(c: Pick<CourtCase, "question" | "summary">, max = 180): string | null {
  const said = (c.question ?? c.summary ?? "").replace(/^(?:\(1\)|1\.)\s*/, "").replace(/^The question presented is\s+/i, "").trim();
  if (!said) return null;
  const line = said.replace(/^./, (m) => m.toUpperCase());
  return line.length <= max ? line : `${line.slice(0, line.lastIndexOf(" ", max)).replace(/[\s,;:(.-]+$/, "")}…`;
}

function CaseRow({ c, today }: { c: CourtCase; today: string }) {
  const about = courtAbout(c);
  return (
    <details id={`court-${c.docket}`} className="group/fold pol-row group">
      <summary className="doc-sum">
        <span className="min-w-0 flex-1">
          <span className="pol-head">
            <span className={`pol-badge border-foreground ${!isOpen(c) ? "bg-chart-sage text-foreground" : "bg-chart-yellow text-black"}`}>
              {isOpen(c) ? courtStage(c, today) : c.outcome}
            </span>{" "}
            <span className="pol-meta">{`No. ${c.docket}`}</span>
          </span>{" "}
          <h3 className="pol-title">
            <cite className="not-italic">{c.name}</cite>
          </h3>{" "}
          {about ? <q className="mt-1.5 block text-base group-open/fold:hidden before:content-none after:content-none">{keepWhole(about)}</q> : null}{" "}
          <span className="mt-1.5 block text-base text-soft">{days(c, today)}</span>
        </span>{" "}
        <FoldCaret />
      </summary>{" "}
      <div className="pol-body">
        {c.question ? (
          <>
            <p className="font-bold text-foreground">The question the Court took</p>{" "}
            <blockquote className="mt-1">
              <p>{keepWhole(c.question)}</p>
            </blockquote>
          </>
        ) : null}{" "}
        {c.summary ? (
          <>
            <p className="mt-3 font-bold text-foreground">What it decided, in the Court&rsquo;s summary</p>{" "}
            <blockquote className="mt-1">
              <p>{keepWhole(c.summary)}</p>
            </blockquote>
          </>
        ) : null}{" "}
        <p className="mt-3 flex flex-wrap gap-x-5">
          {c.opinionUrl ? (
            <a href={c.opinionUrl} rel="noopener" target="_blank" className={LINK}>
              Read the opinion
            </a>
          ) : null}{" "}
          {c.questionUrl ? (
            <a href={c.questionUrl} rel="noopener" target="_blank" className={LINK}>
              The question, on the Court&rsquo;s site
            </a>
          ) : null}{" "}
          <a href={c.docketUrl} rel="noopener" target="_blank" className={LINK}>
            The docket
          </a>
        </p>
      </div>
    </details>
  );
}

/**
 * The Supreme Court's immigration cases: the open ones and the newest decisions with the question and the Court's
 * summary, the older ones a line each. Every case is in the master search with its text.
 */
export function SupremeCourtCases({ cases, today }: { cases: readonly CourtCase[]; today: string }) {
  if (cases.length === 0) return null;
  const lead = cases.slice(0, COURT_LEAD);
  const older = cases.slice(COURT_LEAD);
  const open = cases.filter(isOpen).length;
  const read = cases.reduce((day, c) => (c.readOn > day ? c.readOn : day), "");
  return (
    <>
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>
          {`${cases.length} immigration cases the Supreme Court has taken since October 2007${open > 0 ? `, ${open} of them not decided yet` : ""}. ` +
            "Reversed or vacated means the lower court's ruling didn't stand; affirmed means it did. A person named in a case is shown by initials."}
        </KeepWhole>
      </p>{" "}
      <div id="court-list" className="mt-6 border border-border bg-card">
        {lead.map((c) => (
          <CaseRow key={c.docket} c={c} today={today} />
        ))}
      </div>{" "}
      <ListPages listId="court-list" total={lead.length} perPage={10} phonePerPage={8} paramKey="court" noun="cases" />{" "}
      {older.length > 0 ? (
        <details className="group/fold mt-6 border border-border bg-card">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-5 py-3 font-heading text-lg font-bold sm:px-6">
            <span>{`${older.length} earlier cases`}</span> <FoldCaret />
          </summary>{" "}
          <ul className="border-t-2 border-border/40 px-5 pb-4 pt-3 text-base leading-relaxed sm:px-6">
            {older.map((c) => (
              <li key={c.docket} id={`court-${c.docket}`} className="doc-line">
                <span className="doc-day">{c.decidedOn ? dayLabel(c.decidedOn) : "No day listed"}</span>{" "}
                <a href={c.opinionUrl ?? c.docketUrl} rel="noopener" target="_blank" className="link doc-a">
                  {`${c.name}, No. ${c.docket}`}
                </a>{" "}
                <span className="text-soft">{c.outcome}</span>{" "}
              </li>
            ))}
          </ul>
        </details>
      ) : null}{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {`From the Supreme Court's lists of granted cases, its questions presented and its opinions, read ${dayLabel(read)}.`}
      </p>
    </>
  );
}
