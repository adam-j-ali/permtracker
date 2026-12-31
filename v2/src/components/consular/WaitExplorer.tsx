"use client";

import { Fragment, useState, type ReactNode } from "react";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { ChartTips } from "@/components/data/ChartTips";
import { ChoiceRow } from "@/components/ui/choice-row";
import { IntentLink } from "@/components/ui/intent-link";
import { ChoiceBox } from "@/components/ui/time-frame";

/** One consulate: its country (with that country's page) and each visa kind's next interview. */
export interface WaitPost {
  post: string;
  country: string;
  href: string;
  waits: Record<WaitExplorerKind, { words: string; days: number | null; quick: boolean }>;
}

export type WaitExplorerKind = "work" | "student" | "visitor";

const KINDS = [
  { value: "work", label: "Work" },
  { value: "student", label: "Student" },
  { value: "visitor", label: "Visitor" },
] as const;

/** How many of the longest waits stand before a country is picked. */
const LONGEST = 10;

/**
 * The next interview, by consulate: the world's longest and the ones that can see you within 15 days, until a country
 * is picked; then that country's consulates, shortest first. One row of visa kinds moves both.
 */
export function WaitExplorer({ posts, quickTrend }: {
  posts: readonly WaitPost[];
  /** How the count of quick work-visa consulates moved, under their marks. */
  quickTrend: ReactNode;
}) {
  const [country, setCountry] = useState("");
  const [kind, setKind] = useState<WaitExplorerKind>("work");
  const countries = [...new Set(posts.map((p) => p.country))].sort((a, b) => a.localeCompare(b));
  const max = Math.max(1, ...posts.map((p) => p.waits[kind].days ?? 0));
  const row = (p: WaitPost, sub: boolean): BarRow => {
    const wait = p.waits[kind];
    return {
      key: p.post,
      label: p.post,
      sub: sub ? p.country : undefined,
      value: wait.days,
      nullText: "No figure",
      text: wait.words,
      tone: wait.quick ? "green" : "yellow",
      tip: `${p.post}, ${p.country}\n${wait.words}`,
    };
  };
  const quick = posts.filter((p) => p.waits[kind].quick);
  const here = country ? posts.filter((p) => p.country === country) : [];
  // Shortest first; a consulate with no figure goes last, never as zero.
  const sorted = [...here].sort((a, b) => (a.waits[kind].days ?? Infinity) - (b.waits[kind].days ?? Infinity) || a.post.localeCompare(b.post));
  const longest = [...posts]
    .filter((p) => p.waits[kind].days !== null)
    .sort((a, b) => (b.waits[kind].days ?? 0) - (a.waits[kind].days ?? 0) || a.post.localeCompare(b.post))
    .slice(0, LONGEST);

  return (
    <div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <ChoiceBox label="Country" value={country} onChange={setCountry}>
          <option value="">{"Every country "}</option>
          {countries.map((c) => (
            <option key={c} value={c}>{`${c} `}</option>
          ))}
        </ChoiceBox>{" "}
        <ChoiceRow label="Visa" options={KINDS} value={kind} onChange={setKind} />
      </div>{" "}
      {country ? (
        <div className="mt-5" aria-live="polite">
          <h3 className="font-heading text-lg font-bold">{`${country}: months to the next interview`}</h3>{" "}
          <BarRows className="mt-3" label={`${country}: the next interview at each consulate`} rows={sorted.map((p) => row(p, false))} max={max} />{" "}
          {sorted[0] ? (
            <IntentLink href={sorted[0].href} prefetch={false} className="link mt-3 inline-flex min-h-11 items-center font-semibold">
              {`Every wait in ${country}`}
            </IntentLink>
          ) : null}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-8 [&>*]:min-w-0 md:grid-cols-2">
          <div>
            <h3 className="font-heading text-lg font-bold">The longest waits in the world</h3>{" "}
            <BarRows className="mt-3" label="The longest waits for the next interview" rows={longest.map((p) => row(p, true))} max={max} />
          </div>
          <div>
            <h3 className="font-heading text-lg font-bold">{`${quick.length} can see you within 15 days`}</h3>{" "}
            <ChartTips label="Consulates with an interview within 15 days, one mark each" className="mt-3">
              <ul className="flex flex-wrap gap-1.5">
                {quick.map((p) => (
                  <Fragment key={p.post}>
                    <li data-tip={`${p.post}, ${p.country}\n${p.waits[kind].words}`} className="size-4 bg-chart-green">
                      <span className="sr-only">{`${p.post}, ${p.country}`}</span>
                    </li>{" "}
                  </Fragment>
                ))}
              </ul>
            </ChartTips>{" "}
            <p className="mt-3 text-base text-muted-foreground">{`Each mark is one consulate of ${posts.length}. Tap one for its name.`}</p>{" "}
            {kind === "work" ? <div className="mt-2">{quickTrend}</div> : null}
          </div>
        </div>
      )}
    </div>
  );
}
