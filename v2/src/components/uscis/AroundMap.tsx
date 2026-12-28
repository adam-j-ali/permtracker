"use client";

import { useId, useMemo, useState } from "react";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";

import { BarRows } from "@/components/data/BarRows";
import { FoldCaret } from "@/components/data/Fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { AroundNumbers } from "@/components/uscis/AroundNumbers";
import { aroundRows, aroundView, drawsMap, MAP_SPAN, numberAt, ROW, type AroundCell, type AroundPack } from "@/lib/aroundMap";
import { AROUND_SPAN } from "@/lib/aroundSpan";
import { formatInt, formatShareOf } from "@/lib/format";
import { SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { monthDay } from "@convex/lib/months";

/** One square's side in the drawing, and the gap that sets it off. */
const SIDE = 14;
const GAP = 2;
const STEP = "inline-grid size-11 shrink-0 place-items-center border-2 border-border bg-card disabled:opacity-40";
const FILL: Record<string, string> = {
  good: "fill-chart-green",
  wait: "fill-chart-yellow",
  bad: "fill-chart-red",
  withdrawn: "fill-chart-purple",
  aside: "fill-chart-blue",
  flat: "fill-chart-sage",
};
const MOVED_WORD: Record<string, string> = {
  approved: "approved",
  denied: "denied",
  revoked: "revoked",
  rejected: "rejected",
  withdrawn: "withdrawn",
  rfe: "sent an evidence request",
  closed: "closed",
};

const square = (i: number) => `M${i * SIDE + GAP / 2} ${GAP / 2}h${SIDE - GAP}v${SIDE - GAP}h${GAP - SIDE}z`;
const tintOf = (pack: AroundPack, c: AroundCell) => SAMPLE_GROUP_TINT[pack.groups[c[1]]!] ?? "flat";

/** Twenty-five numbers in a row: a square each in its status colour, hollow where the sample didn't check it. */
function Row({ pack, byPlace, from, form, at, onPick }: { pack: AroundPack; byPlace: Map<number, AroundCell>; from: number; form: string | null; at: number | null; onPick: (places: number) => void }) {
  const paths = new Map<string, string>();
  let empty = "";
  for (let i = 0; i < ROW; i++) {
    const c = byPlace.get(from + i);
    if (!c) empty += square(i);
    else {
      const key = `${tintOf(pack, c)}${form === null || pack.forms[c[2]] === form ? "" : " off"}`;
      paths.set(key, (paths.get(key) ?? "") + square(i));
    }
  }
  const place = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.min(ROW - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * ROW)));
    if (byPlace.has(from + i)) onPick(from + i);
  };
  const picked = at !== null && at >= from && at < from + ROW ? at - from : null;
  return (
    <svg viewBox={`0 0 ${ROW * SIDE} ${SIDE}`} className="block w-full cursor-pointer" onPointerMove={(e) => e.pointerType === "mouse" && place(e)} onPointerDown={place}>
      <path d={empty} className="fill-none stroke-border" strokeOpacity={0.35} />
      {[...paths].map(([key, d]) => (
        <path key={key} d={d} className={`${FILL[key.replace(" off", "")]} stroke-foreground`} strokeWidth={0.75} opacity={key.endsWith(" off") ? 0.16 : 1} />
      ))}
      {picked === null ? null : <path d={square(picked)} className="fill-none stroke-foreground" strokeWidth={3} />}
    </svg>
  );
}

/**
 * The numbers around a receipt, each one a square in its status colour with the reader's own between the lower and the
 * higher ones: how far to look, which form, what the squares add up to, what moved this week, and any one of them read
 * out. The buttons beside the reading walk the same numbers for a keyboard; the bar and the sentence say in words what
 * the colours show.
 */
export function AroundMap({ receipt, pack, ownForm }: { receipt: string; pack: AroundPack; ownForm?: string | null }) {
  const id = useId();
  const [span, setSpan] = useState(MAP_SPAN);
  const [form, setForm] = useState<string | null>(null);
  const [asked, setAsked] = useState<number | null>(null);
  const view = useMemo(() => aroundView(pack, span, form), [pack, span, form]);
  const byPlace = useMemo(() => new Map(pack.cells.map((c) => [c[0], c])), [pack]);
  const rows = useMemo(() => aroundRows(span), [span]);
  const walk = useMemo(() => pack.cells.filter((c) => Math.abs(c[0]) <= span && (form === null || pack.forms[c[2]] === form)), [pack, span, form]);
  const nearest = walk.reduce((best, c, i) => (best < 0 || Math.abs(c[0]) < Math.abs(walk[best]![0]) ? i : best), -1);
  const found = asked === null ? -1 : walk.findIndex((c) => c[0] === asked);
  const i = found >= 0 ? found : nearest;
  const one = i >= 0 ? walk[i]! : null;
  const movedAll = view.moved.reduce((n, m) => n + m.n, 0);
  const named = view.moved.filter((m) => MOVED_WORD[m.grp]);
  const others = movedAll - named.reduce((n, m) => n + m.n, 0);
  const movedParts = [...named.map((m) => `${formatInt(m.n)} ${MOVED_WORD[m.grp]}`), ...(others > 0 ? [`${formatInt(others)} to another step`] : [])];
  const moves = (
    <p className="mt-2 text-base leading-relaxed">
      {`From ${monthDay(pack.from)} to ${monthDay(pack.to)} we saw ${formatInt(movedAll)} of them change: ${movedParts.join(", ")}.`}
    </p>
  );
  const draw = (list: [number, number][]) => (
    <div className="grid grid-cols-1 gap-x-3 [&>*]:min-w-0 lg:grid-cols-2">
      {list.map(([from]) => (
        <Row key={from} pack={pack} byPlace={byPlace} from={from} form={form} at={one ? one[0] : null} onPick={setAsked} />
      ))}
    </div>
  );
  // Hardly any of the 500 checked: the counts and the bar say it all, and the squares would be nearly all empty.
  if (!drawsMap(pack)) {
    return (
      <div>
        {view.of > 0 ? (
          <AroundNumbers counts={view.counts} checked={view.of} span={span} />
        ) : (
          <p className="text-base">{`Our sample has checked none of the ${formatInt(MAP_SPAN * 2)} numbers nearest yours.`}</p>
        )}{" "}
        {movedAll > 0 ? moves : null}
      </div>
    );
  }
  return (
    <div>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div className="min-w-0 flex-[2_1_14rem]">
          <label htmlFor={`${id}-span`} className="text-sm font-semibold">
            Numbers on each side
          </label>{" "}
          <span className="flex min-h-11 items-center gap-3">
            <input
              id={`${id}-span`}
              type="range"
              min={ROW}
              max={AROUND_SPAN}
              step={ROW}
              value={span}
              onChange={(e) => setSpan(Number(e.target.value))}
              className="min-h-11 min-w-0 flex-1 accent-[var(--primary-text)]"
            />{" "}
            <span aria-hidden="true" className="w-10 text-right font-mono text-lg font-bold tabular-nums">
              {span}
            </span>
          </span>
        </div>{" "}
        <ChoiceBox label="Form" value={form ?? "every"} onChange={(v) => setForm(v === "every" ? null : v)}>
          <option value="every">{`Every form (${formatInt(view.checked)})`}</option>
          {view.forms.map((f) => (
            <option key={f.form} value={f.form}>
              {`${f.form || "Form not shown"}${f.form && f.form === ownForm ? ", yours" : ""} (${formatInt(f.n)}) `}
            </option>
          ))}
          {form !== null && !view.forms.some((f) => f.form === form) ? <option value={form}>{`${form || "Form not shown"} (0)`}</option> : null}
        </ChoiceBox>
      </div>{" "}
      <div className="mt-4" aria-live="polite">
        {view.of > 0 ? (
          <AroundNumbers counts={view.counts} checked={view.of} span={span} form={form ? { name: form, ofChecked: view.checked } : undefined} />
        ) : (
          <p className="text-base">Our sample checked none of these. A wider look may find some.</p>
        )}{" "}
        {movedAll > 0 ? moves : null}
      </div>{" "}
      <div className="mt-5" aria-hidden="true">
        <p className="mb-3 text-sm text-muted-foreground">A colored square is a number our sample checked. An empty one hasn&apos;t been checked.</p>{" "}
        <p className="mb-1 text-sm text-muted-foreground">Lower numbers</p>
        {draw(rows.lower)}
        <p className="my-2 flex items-center gap-2 font-mono text-sm font-bold">
          <span className="size-4 border-2 border-foreground bg-primary" /> {receipt} <span className="font-sans">yours</span>
        </p>
        {draw(rows.higher)}
        <p className="mt-1 text-sm text-muted-foreground">Higher numbers</p>
      </div>{" "}
      {one ? (
        <div className="mt-4 flex items-center gap-3 border-2 border-border bg-tint p-3">
          <button type="button" className={STEP} aria-label="The checked number before" disabled={i === 0} onClick={() => setAsked(walk[i - 1]![0])}>
            <CaretLeftIcon aria-hidden="true" className="size-4" weight="bold" />
          </button>{" "}
          <p className="min-w-0 flex-1 text-base leading-snug" aria-live="polite">
            <span className="font-mono font-bold">{numberAt(receipt, one[0])}</span>{" "}
            <span className="block">
              {keepWhole(`${pack.forms[one[2]] || "Form not shown"}, ${(SAMPLE_GROUP_WORD[pack.groups[one[1]]!] ?? pack.groups[one[1]]!).toLowerCase()}`)}
            </span>{" "}
            <span className="block text-sm text-muted-foreground">{pack.statuses[one[3]]}</span>
          </p>{" "}
          <button type="button" className={STEP} aria-label="The checked number after" disabled={i === walk.length - 1} onClick={() => setAsked(walk[i + 1]![0])}>
            <CaretRightIcon aria-hidden="true" className="size-4" weight="bold" />
          </button>
        </div>
      ) : null}{" "}
      {form === null && view.forms.length > 1 ? (
        <details className="group/fold mt-5 border-t border-border">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2">
            <h3 className="font-heading text-lg font-bold">Which forms they are</h3> <FoldCaret />
          </summary>{" "}
          <BarRows
            inline
            className="mt-3"
            label="Forms among the numbers around yours"
            rows={view.forms.slice(0, 6).map((f) => ({
              key: f.form || "none",
              label: `${f.form || "Form not shown"}${f.form && f.form === ownForm ? ", yours" : ""}`,
              value: f.n,
              text: `${formatInt(f.n)} (${formatShareOf(f.n, view.checked)})`,
            }))}
          />
        </details>
      ) : null}
    </div>
  );
}
