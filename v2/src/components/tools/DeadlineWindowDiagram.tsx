import { ChartTips } from "@/components/data/ChartTips";
import { formatAsOf } from "@/lib/dolFormat";
import { cn } from "@/lib/utils";
import { dayNumber } from "@/lib/time";

/**
 * The deadline calculator's own drawing: the case's windows on one date axis.
 *
 * The regulations define spans, and spans want to be drawn — the 180-day
 * filing window, the 30-day quiet period after recruitment, the prevailing
 * wage validity that caps everything. Reading four dates as four rows of text
 * hides the one thing that matters: how the spans sit against each other.
 *
 * Doctrine notes: labels live in a fixed left column (over their span on a
 * phone), never inside the data-driven bars (a short window would swallow its
 * label); it's drawn once for each width so a phone needs no sideways scroll;
 * geometry derives from the real dates through one scale.
 */

export interface DeadlineWindowDiagramProps {
  /** All ISO YYYY-MM-DD. */
  pwdDate: string;
  pwdExpiration: string;
  firstRecruitment?: string;
  lastRecruitment?: string;
  windowOpens?: string;
  windowCloses?: string;
  isPwdLimited?: boolean;
  className?: string;
}

// The computer's drawing, row names in a left column, and the phone's, each name over its own span.
const WIDE = { W: 720, ROW_H: 44, left: 148, over: false, font: 13 } as const;
const NARROW = { W: 320, ROW_H: 56, left: 12, over: true, font: 14 } as const;
const PAD = { top: 26, right: 16, bottom: 34 };

// The steps' own hues (wage request blue, recruitment purple), yellow for a wait, lime for the window to file in.
const FILL = {
  wage: "var(--chart-blue)",
  recruitment: "var(--chart-purple)",
  wait: "var(--chart-yellow)",
  file: "var(--primary)",
} as const;

export function DeadlineWindowDiagram({
  pwdDate,
  pwdExpiration,
  firstRecruitment,
  lastRecruitment,
  windowOpens,
  windowCloses,
  isPwdLimited,
  className,
}: DeadlineWindowDiagramProps) {
  const rows: {
    label: string;
    from: string;
    to: string;
    tone: keyof typeof FILL;
  }[] = [
    { label: "Wage validity", from: pwdDate, to: pwdExpiration, tone: "wage" },
  ];
  if (firstRecruitment) {
    rows.push({
      label: "Recruitment",
      from: firstRecruitment,
      to: lastRecruitment ?? firstRecruitment,
      tone: "recruitment",
    });
  }
  if (lastRecruitment && windowOpens) {
    rows.push({
      label: "Quiet period",
      from: lastRecruitment,
      to: windowOpens,
      tone: "wait",
    });
  }
  if (windowOpens && windowCloses && windowOpens <= windowCloses) {
    rows.push({
      label: "Filing window",
      from: windowOpens,
      to: windowCloses,
      tone: "file",
    });
  } else if (!windowOpens && windowCloses && firstRecruitment) {
    rows.push({
      label: "Filing closes",
      from: firstRecruitment,
      to: windowCloses,
      tone: "file",
    });
  }
  if (rows.length < 2) return null;

  const d0 = Math.min(...rows.map((r) => dayNumber(r.from)));
  const d1 = Math.max(...rows.map((r) => dayNumber(r.to)));
  if (d1 <= d0) return null;
  const draw = ({ W, ROW_H, left, over, font }: typeof WIDE | typeof NARROW, box: string) => {
    const px = (iso: string) =>
      left + ((dayNumber(iso) - d0) / (d1 - d0)) * (W - left - PAD.right);
    // The two end dates sit on one line unless they'd print over each other (a phone's narrow axis), then the second drops.
    const size = over ? 14 : 12;
    const wide = (iso: string) => (formatAsOf(iso) ?? "").length * size * 0.6;
    const first = rows[0]!.from;
    const last = rows[rows.length - 1]!.to;
    const drop = px(last) - wide(last) < px(first) + wide(first) + 8 ? size + 4 : 0;
    const H = PAD.top + rows.length * ROW_H + PAD.bottom + drop;

    return (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="The case's regulatory windows drawn on one date axis"
          className={`h-auto w-full border-border bg-card border ${box}`}
        >
          {/* Date rails at the domain's ends. */}
          {/* The rails mark the domain's two ends, so the label must sit at
              the date's own x. An earlier version drew the LINE at px(iso)
              and the LABEL at a fixed page edge, which put "February 28" 204
              units away, directly under June 30 — a date the axis never
              labelled at all. They are one thing and share one coordinate. */}
          {[
            { iso: rows[0]!.from, anchor: "start" as const },
            { iso: rows[rows.length - 1]!.to, anchor: "end" as const },
          ].map((t) => (
            <g key={t.iso + t.anchor}>
              <line
                x1={px(t.iso)}
                x2={px(t.iso)}
                y1={PAD.top - 8}
                y2={H - PAD.bottom - drop + 6}
                stroke="var(--border)"
                strokeOpacity="0.3"
              />
              <text
                x={px(t.iso)}
                y={H - PAD.bottom - drop + 24 + (t.anchor === "end" ? drop : 0)}
                textAnchor={t.anchor}
                fontSize={size}
                fontFamily="var(--font-mono)"
                fontWeight="700"
                fill="var(--foreground)"
                fillOpacity="0.7"
              >
                {formatAsOf(t.iso)}
              </text>
            </g>
          ))}

          {rows.map((r, i) => {
            const y = PAD.top + i * ROW_H;
            const x0 = px(r.from);
            const x1 = Math.max(px(r.to), x0 + 3);
            return (
              <g key={r.label}>
                <text
                  x={over ? left : left - 12}
                  y={over ? y + 12 : y + 20}
                  textAnchor={over ? "start" : "end"}
                  fontSize={font}
                  fontFamily="var(--font-body)"
                  fontWeight="700"
                  fill="var(--foreground)"
                >
                  {r.label}
                </text>
                {/* EACH SPAN CARRIES ITS OWN DATES. The axis prints a handful
                    of ticks, so a reader could see that the filing window ends
                    "somewhere after August" and had no way to ask when. The
                    band is focusable with an aria-label, so the dates are
                    reachable by keyboard and read by a screen reader, and
                    ChartTips gives the same text on hover, tap and arrow
                    keys. A pointer-only tooltip would hide it from the
                    keyboard and from every phone. */}
                <rect
                  x={x0}
                  y={over ? y + 20 : y + 6}
                  width={x1 - x0}
                  height={22}
                  fill={FILL[r.tone]}
                  stroke="var(--border)"
                  strokeWidth="2"
                  tabIndex={0}
                  role="img"
                  aria-label={`${r.label}: ${formatAsOf(r.from)} to ${formatAsOf(r.to)}`}
                  style={{ outlineOffset: "2px" }}
                  data-tip={`${r.label}\n${formatAsOf(r.from)} to ${formatAsOf(r.to)}${r.label === "Filing window" && isPwdLimited ? "\nCapped by the wage expiration" : ""}`}
                />
                {r.label === "Filing window" && isPwdLimited ? (
                  <text
                    x={over ? W - PAD.right : x1}
                    y={over ? y + ROW_H + 2 : y - 2}
                    textAnchor="end"
                    fontSize={over ? 14 : 11}
                    fontFamily="var(--font-body)"
                    fontWeight="700"
                    fill="var(--foreground)"
                    fillOpacity="0.7"
                  >
                    capped by wage expiration
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
    );
  };

  return (
    <figure className={cn("m-0", className)}>
      <ChartTips label="The case's regulatory windows" scroll="-mx-1 px-1">
        {draw(WIDE, "hidden sm:block sm:min-w-[560px]")}{" "}
        {draw(NARROW, "block sm:hidden")}
      </ChartTips>
      <figcaption className="mt-3 text-sm text-muted-foreground">
        Every span from the dates entered, drawn to one scale.
      </figcaption>
    </figure>
  );
}
