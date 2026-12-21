import { FILERS, WORK_DETAILS, WORK_FIELDS, WORK_SECTORS, type WorkDetailField } from "@/lib/communityTimeline";
import { formatInt, formatPercent, formatShareOf } from "@/lib/format";
import type { WorkDetailGroup } from "@/lib/reportedSummary";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * How people's own NIW (or EB-1) petitions were decided by the three details a timeline may add: the field of work,
 * research or industry, and who filed. Totals only, as the build stores them (scripts/lib_reported_summary.py
 * detail_view): each group's approved share of its decided petitions, its count and its 95% range, and only groups
 * past the floor, which the build applies and the parser holds again. A bar per group, with the range drawn on it.
 *
 * With no group past the floor, it's the one line inviting people to add their details, nothing else.
 */

const DETAIL: Record<WorkDetailField, { title: string; list: readonly { id: string; label: string }[] }> = {
  workField: { title: "By field of work", list: WORK_FIELDS },
  workSector: { title: "Research or industry", list: WORK_SECTORS },
  filedBy: { title: "Who filed", list: FILERS },
};

const pct = (percent: number) => formatPercent(percent / 100, 0);

export function WorkDetailOutcomes({
  groups,
  floor,
  name = "NIW",
  shareHref = "#share",
}: {
  groups: readonly WorkDetailGroup[];
  /** The decided petitions a group needs before it shows. */
  floor: number;
  /** The petition's name in the copy: "NIW" or "EB-1". */
  name?: string;
  /** The page's own share form. */
  shareHref?: string;
}) {
  if (groups.length === 0) {
    return (
      <p className="max-w-3xl text-base leading-relaxed text-soft">
        <a href={shareHref} className="link">
          Add your field of work
        </a>
        {keepWhole(` to your ${name} timeline, with research or industry and who filed it, so others can see how petitions like theirs were decided.`)}
      </p>
    );
  }
  return (
    <div className="max-w-2xl">
      <h3 className="font-heading text-lg font-bold">{keepWhole(`How ${name} petitions were decided, by field and who filed`)}</h3>{" "}
      <p className="mt-1 text-base leading-relaxed text-soft">
        {keepWhole(`People's own reports of their ${name} petitions, each group once ${formatInt(floor)} have a decision.`)}{" "}
        <a href={shareHref} className="link">
          Share yours
        </a>
        .
      </p>{" "}
      {WORK_DETAILS.map((detail) => {
        const rows = groups.filter((g) => g.detail === detail).sort((a, b) => b.decided - a.decided || a.value.localeCompare(b.value));
        if (rows.length === 0) return null;
        const { title, list } = DETAIL[detail];
        return (
          <div key={detail} className="mt-5">
            <p className="text-base font-semibold">{title}</p>{" "}
            <dl className="mt-2 space-y-3">
              {rows.map((g) => (
                // One row of the list: a dt and its dd's only (axe: no other element sits in a dl's row).
                <div key={g.value} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
                  <dt className="text-base">{keepWhole(list.find((o) => o.id === g.value)?.label ?? g.value)}</dt>{" "}
                  <dd className="font-heading text-xl font-bold tabular-nums">{formatShareOf(g.approved, g.decided)} approved</dd>{" "}
                  <dd className="col-span-2">
                    <span aria-hidden="true" className="relative mt-1 block h-3 w-full border border-input bg-card">
                      <span className="absolute inset-y-0 left-0 border-r-2 border-data-good-ink bg-chart-green" style={{ width: `${g.share * 100}%` }} />{" "}
                      <span className="absolute -inset-y-1 border-x-2 border-foreground" style={{ left: `${g.low}%`, width: `${g.high - g.low}%` }}>
                        <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-foreground" />
                      </span>
                    </span>{" "}
                    <span className="mt-1.5 block text-sm text-muted-foreground tabular-nums">
                      {`${formatInt(g.approved)} of ${formatInt(g.decided)} decided. 95% range: ${pct(g.low)} to ${pct(g.high)}.`}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
    </div>
  );
}
