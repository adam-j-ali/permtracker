import { hitRow, hitSpan } from "@/components/data/ChartHit";
import { ChartHitRows } from "@/components/data/ChartHitRows";
import { ChartTips } from "@/components/data/ChartTips";
import { evenTickIndices, tickAnchor } from "@/components/tools/chartTicks";
import { segments, toWeeks, weekStart, type ActivityDay } from "@/lib/activityStats";
import { formatInt } from "@/lib/format";
import { monthTick, shortDate } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * Decisions per week across the whole record, drawn with its holes intact.
 *
 * WHY WEEKLY. The series is daily, but 947 days across a 626-unit plot gives
 * each day 0.66 units, and the weekday-to-weekend swing (a mean near 520
 * against 91 on Saturday) reads as noise rather than as throughput. Weeks keep
 * every day in the drawing and leave about 135 points, which is legible.
 *
 * A ZERO AND A BREAK ARE OPPOSITE FACTS AND THIS CHART DRAWS THEM DIFFERENTLY.
 * October 2025 has no rows in
 * the disclosure series, and that series is `GROUP BY decision_date` over the
 * corpus, so no row means DOL decided NOTHING that day. Drawn as a hole, the
 * largest stoppage in the record was invisible; zero-filled by the caller, it
 * is a line on the floor for three straight weeks, which is what happened.
 * The only true break here is between two DIFFERENT instruments, where the
 * quarterly file ends and the live scan has not begun.
 * Drawing THAT as zero would invent a second national outage that never
 * happened. So: zeros are drawn, instruments are separated, and a period DOL
 * announced it had stopped gets an annotation naming the announcement.
 *
 * WHY TWO COLOURS. The two runs at the right come from different instruments,
 * not different weeks of one instrument: everything up to the last published
 * quarter is derived from the disclosure corpus, and everything after is the
 * per-case scan of flag.dol.gov. Different meaning gets a different colour,
 * never a different opacity, because two shapes that differ only in opacity
 * end up sharing one caption.
 */

/** The computer draws a point a week; a phone draws a point a quarter, the weekly average, so every year fits. */
const W = 720;
const NARROW = 300;
const H = 260;
const PAD_L = 60;
const PAD_R = 14;
const PAD_T = 16;
const PAD_B = 40;

export interface PaceSeries {
  /** Legend label for this instrument. */
  label: string;
  /**
   * A CSS colour, resolved from a theme token by the caller.
   *
   * Must be an `-ink` / `-text` token. A chart line is a graphical object a
   * reader has to see to read the chart, so WCAG 1.4.11's 3:1 floor applies,
   * and the bare tokens miss it in light mode: `--primary` measures 2.05:1 on
   * the real #FAFAFA page against `--primary-text` at 4.70:1. In dark the two
   * resolve to the same hex, so the -ink choice costs nothing.
   */
  color: string;
  days: readonly ActivityDay[];
}

export interface PaceAnnotation {
  /** Any date inside the period being marked. */
  date: string;
  /** Short label, drawn at the top of the rule. */
  label: string;
}

const QUARTERS = ["Jan to Mar", "Apr to Jun", "Jul to Sep", "Oct to Dec"];
/** "2025-3" for any day from October to December 2025. */
function quarterKey(iso: string): string {
  return `${iso.slice(0, 4)}-${Math.floor((Number(iso.slice(5, 7)) - 1) / 3)}`;
}
function quarterLabel(key: string): string {
  const [year, q] = key.split("-");
  return `${QUARTERS[Number(q)]} ${year}`;
}

function weekLabel(iso: string): string {
  return `Week of ${shortDate(iso) ?? iso}`;
}

export function DecisionPaceChart({
  series,
  annotations = [],
  className,
}: {
  series: PaceSeries[];
  /**
   * Periods worth naming ON the drawing.
   *
   * Reserved for something the reader would otherwise misread, and only when
   * it can be sourced. The October 2025 collapse is the case this exists for:
   * without a marker it reads as a rendering fault, and with one that asserts
   * a cause it would be us guessing. The label says what DOL said.
   */
  annotations?: PaceAnnotation[];
  className?: string;
}) {
  // One week axis across every instrument, so a week sits at the same x
  // whichever series holds it. Built from the union's own ends rather than
  // per series, or the two runs would each be stretched to the full width and
  // the six-week hole between them would vanish.
  const all = series.flatMap((s) => [...s.days]).sort((a, b) => a.date.localeCompare(b.date));
  if (all.length === 0) return null;
  const spine = toWeeks(all);
  if (spine.length < 3) return null;
  // Every calendar week between the ends, named, so a tick can label a week
  // that no series happens to cover and a series' own weeks can be looked up
  // by name to find their place on the shared axis.
  const weekNames: string[] = [];
  const cursor = new Date(`${weekStart(all[0]!.date)}T00:00:00Z`);
  for (let i = 0; i < spine.length; i++) {
    weekNames.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  const weekIndex = new Map(weekNames.map((name, i) => [name, i] as const));

  const runs = series.flatMap((s) =>
    segments(toWeeks(s.days)).map((run) => ({
      color: s.color,
      label: s.label,
      points: run.map(({ week }) => ({
        i: weekIndex.get(week.weekStart) ?? 0,
        total: week.total,
        week,
      })),
    })),
  );
  const values = runs.flatMap((r) => r.points.map((p) => p.total));
  if (values.length === 0) return null;
  const max = Math.max(...values);

  const plotH = H - PAD_T - PAD_B;
  const y = (v: number) => PAD_T + plotH - (v / max) * plotH;
  const yTicks = [0, max / 2, max];
  // One hover column per plotted week, whichever instrument holds it.
  const plotted = runs
    .flatMap((run) => run.points.map((p) => ({ ...p, label: run.label })))
    .sort((a, b) => a.i - b.i);

  const x = (i: number) => PAD_L + (i * (W - PAD_L - PAD_R)) / Math.max(1, spine.length - 1);
  const ticks = evenTickIndices(spine.length, 7);
  // A phone's points: each series' weeks of one quarter, averaged, so a quarter only part covered draws no cliff.
  const quarterly = runs.map((run) => {
    const by = new Map<string, { i: number; sum: number; n: number }>();
    for (const p of run.points) {
      const k = quarterKey(p.week.weekStart);
      const q = by.get(k) ?? { i: 0, sum: 0, n: 0 };
      q.i += p.i;
      q.sum += p.total;
      q.n += 1;
      by.set(k, q);
    }
    return {
      ...run,
      quarters: [...by].map(([k, q]) => ({ k, i: q.i / q.n, avg: q.sum / q.n })),
    };
  });
  const narrowX = (i: number) => PAD_L + (i * (NARROW - PAD_L - PAD_R)) / Math.max(1, spine.length - 1);
  const narrowTicks = evenTickIndices(spine.length, 3);
  return (
    <div className={className}>
      <ul className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
        {series.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-[3px] w-8"
              style={{ background: s.color }}
            />{" "}
            <span>{keepWhole(s.label)}</span>
          </li>
        ))}
      </ul>{" "}
      <p className="mb-2 text-sm text-muted-foreground sm:hidden">The weekly average, a point a quarter.</p>{" "}
      <ChartTips label="Decisions per week" scroll="-mx-1 px-1" startAtEnd>
        <svg
          viewBox={`0 0 ${NARROW} ${H}`}
          className="block h-auto w-full sm:hidden"
          role="img"
          aria-label={`Average decisions per week, by quarter, from ${(monthTick(weekNames[0] ?? "") ?? weekNames[0] ?? "")} to ${(monthTick(weekNames[weekNames.length - 1] ?? "") ?? weekNames[weekNames.length - 1] ?? "")}.`}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={PAD_L} x2={NARROW - PAD_R} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={v === 0 ? 2 : 1} opacity={v === 0 ? 1 : 0.35} />
              <text x={PAD_L - 8} y={y(v) + 5} textAnchor="end" fontSize="14" fill="var(--muted-foreground)" className="font-mono">
                {Math.round(v).toLocaleString("en-US")}
              </text>
            </g>
          ))}
          {annotations.map((a) => {
            const i = weekIndex.get(weekStart(a.date));
            if (i === undefined) return null;
            const past = narrowX(i) > NARROW / 2;
            return (
              <g key={a.date}>
                <line x1={narrowX(i)} x2={narrowX(i)} y1={PAD_T} y2={PAD_T + plotH} stroke="var(--data-none-ink)" strokeWidth="1.5" strokeDasharray="4 3" />
                <text x={narrowX(i) + (past ? -6 : 6)} y={PAD_T + 12} textAnchor={past ? "end" : "start"} fontSize="14" fill="var(--data-none-ink)" className="font-mono">
                  {a.label}
                </text>
              </g>
            );
          })}
          {quarterly.map((run, n) =>
            run.quarters.length === 1 ? (
              <circle key={`${run.label}-${n}`} cx={narrowX(run.quarters[0]!.i)} cy={y(run.quarters[0]!.avg)} r="4" fill={run.color} />
            ) : (
              <polyline
                key={`${run.label}-${n}`}
                points={run.quarters.map((q) => `${narrowX(q.i).toFixed(1)},${y(q.avg).toFixed(1)}`).join(" ")}
                fill="none"
                stroke={run.color}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            ),
          )}
          {narrowTicks.map((i, n) => (
            <text key={i} x={narrowX(i)} y={H - 12} textAnchor={tickAnchor(n, narrowTicks.length)} fontSize="14" fill="var(--muted-foreground)" className="font-mono">
              {(monthTick(weekNames[i] ?? "") ?? weekNames[i] ?? "")}
            </text>
          ))}
          <ChartHitRows
            y={PAD_T}
            height={plotH}
            rows={quarterly
              .flatMap((run) => run.quarters.map((q) => ({ ...q, label: run.label })))
              .sort((a, b) => a.i - b.i)
              .map((q, n, all) =>
                hitRow(
                  hitSpan(n, all.length, (at) => narrowX(all[at]!.i), PAD_L, NARROW - PAD_R),
                  narrowX(q.i),
                  y(q.avg),
                  `${quarterLabel(q.k)}\n${formatInt(Math.round(q.avg))} decided a week on average\n${q.label}`,
                ),
              )}
          />
        </svg>{" "}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="hidden h-auto w-full sm:block sm:min-w-[44rem]"
          role="img"
          aria-label={`Decisions per week from ${(monthTick(weekNames[0] ?? "") ?? weekNames[0] ?? "")} to ${(monthTick(weekNames[weekNames.length - 1] ?? "") ?? weekNames[weekNames.length - 1] ?? "")}, peaking at ${max.toLocaleString("en-US")} in one week. A week DOL decided nothing is drawn at zero, and a break in the line separates two different sources rather than marking a stoppage.`}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--border)"
                strokeWidth={v === 0 ? 2 : 1}
                opacity={v === 0 ? 1 : 0.35}
              />
              <text
                x={PAD_L - 8}
                y={y(v) + 5}
                textAnchor="end"
                fontSize="15"
                fill="var(--muted-foreground)"
                className="font-mono"
              >
                {Math.round(v).toLocaleString("en-US")}
              </text>
            </g>
          ))}
          {annotations.map((a) => {
            const i = weekIndex.get(weekStart(a.date));
            if (i === undefined) return null;
            return (
              <g key={a.date}>
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={PAD_T}
                  y2={PAD_T + plotH}
                  stroke="var(--data-none-ink)"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <text
                  // A label near the newest end reads back to the left, so it stays on the drawing.
                  x={x(i) + (x(i) > W / 2 ? -6 : 6)}
                  y={PAD_T + 12}
                  textAnchor={x(i) > W / 2 ? "end" : "start"}
                  fontSize="14"
                  fill="var(--data-none-ink)"
                  className="font-mono"
                >
                  {a.label}
                </text>
              </g>
            );
          })}
          {runs.map((run, n) =>
            // A run of one week cannot be a line. Drawing it as a dot says
            // "one measurement here", which is exactly what it is: the live
            // scan has produced a single complete week so far.
            run.points.length === 1 ? (
              <circle
                key={`${run.label}-${n}`}
                cx={x(run.points[0]!.i)}
                cy={y(run.points[0]!.total)}
                r="4"
                fill={run.color}
              />
            ) : (
              <polyline
                key={`${run.label}-${n}`}
                points={run.points
                  .map((p) => `${x(p.i).toFixed(1)},${y(p.total).toFixed(1)}`)
                  .join(" ")}
                fill="none"
                stroke={run.color}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            ),
          )}
          {ticks.map((i, n) => (
            <text
              key={i}
              x={x(i)}
              y={H - 12}
              textAnchor={tickAnchor(n, ticks.length)}
              fontSize="15"
              fill="var(--muted-foreground)"
              className="font-mono"
            >
              {(monthTick(weekNames[i] ?? "") ?? weekNames[i] ?? "")}
            </text>
          ))}
          {/* A column per week, drawn by the browser: a thousand of them drawn here were 0.83 MB of the page. */}
          <ChartHitRows
            y={PAD_T}
            height={plotH}
            rows={plotted.map((p) =>
              hitRow(
                hitSpan(p.i, spine.length, x, PAD_L, W - PAD_R),
                x(p.i),
                y(p.total),
                `${weekLabel(p.week.weekStart)}\n${formatInt(p.week.total)} decided\n${formatInt(p.week.certified)} certified\n${formatInt(p.week.denied)} denied\n${formatInt(p.week.withdrawn)} withdrawn\n${p.label}`,
              ),
            )}
          />
        </svg>
      </ChartTips>
    </div>
  );
}
