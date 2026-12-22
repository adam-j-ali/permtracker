import Link from "next/link";

import { CaveatFold } from "@/components/ui/note";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { marginWords } from "@/lib/floors";
import { formatInt } from "@/lib/format";
import { rfeMargin, rfeWait, type RfeWait, type SampleRfeDoc } from "@/lib/rfeSample";
import type { StepTimesDoc } from "@/lib/uscisSteps";

const one = (n: number) => `${n.toFixed(1)}%`;

function waitWords(w: RfeWait): string {
  if (w.kind === "by") {
    return `Of ${formatInt(w.watched)} requests we followed for ${w.days} days, ${one(w.pct)} had a decision by then, ${marginWords(w.margin)}.`;
  }
  const range =
    w.low !== null && w.high !== null
      ? `, likely ${w.low} to ${w.high}`
      : w.low !== null
        ? `, likely ${w.low} or more`
        : "";
  return `Half had a decision within ${w.days} days of the request${range}, from ${formatInt(w.watched)} requests we followed.`;
}

/** How often each form's cases in our sample showed a request for evidence, and the days from it to a decision. */
export function SampleRfe({ doc, steps }: { doc: SampleRfeDoc | null; steps: StepTimesDoc | null }) {
  if (!doc || doc.forms.length === 0) return null;
  const top = Math.max(...doc.forms.map((f) => f.high));
  return (
    <section id="our-sample" className="mt-12 scroll-mt-24" aria-labelledby="our-sample-title">
      <h2 id="our-sample-title" className="font-heading text-2xl font-bold">
        <KeepWhole>{"I-140, I-485, I-765 and I-130, from our own sample"}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>
          {`USCIS doesn't publish these. They're the share of the cases we check on USCIS's Case Status page that have shown a request for evidence, as of ${formatAsOf(doc.as_of)}.`}
        </KeepWhole>
      </p>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        {doc.forms.map((f) => {
          const wait = rfeWait(steps, f.form);
          return (
            <li key={f.form} className="border-2 border-border bg-card p-4">
              <h3 className="font-heading text-lg font-bold">{keepWhole(f.form)}</h3>{" "}
              <p className="mt-1 font-heading text-4xl font-bold tabular-nums">{one(f.share)}</p>{" "}
              <div aria-hidden="true" className="mt-2 h-3 border border-border bg-background">
                <div className="h-full bg-chart-blue" style={{ width: `${(f.share / top) * 100}%` }} />
              </div>{" "}
              <p className="mt-2 text-base leading-relaxed">
                {`of ${formatInt(f.cases)} cases showed a request (${formatInt(f.asked)}), ${marginWords(rfeMargin(f))}.`}
              </p>{" "}
              {wait ? <p className="mt-2 border-t-2 border-border pt-2 text-base leading-relaxed">{waitWords(wait)}</p> : null}
            </li>
          );
        })}
      </ul>{" "}
      <CaveatFold title="How these are counted" className="mt-4">
        <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
          <li>
            A case already decided when we first read it is left out, because the status page shows only its decision and
            any earlier request can&apos;t be seen.
          </li>{" "}
          <li>Many of these cases are still open, so some will get a request later and the share can rise.</li>{" "}
          <li>
            {steps
              ? `The days count only requests we saw arrive since ${formatAsOf(steps.since)}, when we began checking each case again. A request with no decision yet counts as at least that long.`
              : "The days count only requests we saw arrive."}
          </li>{" "}
          <li>
            We read blocks of neighbouring receipt numbers, so the margin is worked out over blocks, which makes it wider.
          </li>
        </ul>
      </CaveatFold>{" "}
      <p className="mt-4 text-base">
        <Link href="/uscis-case-status" className="link inline-flex min-h-11 items-center">
          Check your own receipt
        </Link>
      </p>
    </section>
  );
}
