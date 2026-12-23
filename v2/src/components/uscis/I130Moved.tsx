import Link from "next/link";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatPercent } from "@/lib/format";
import { I130_MOVED_ID, I130_MOVED_QUESTION, i130MovedAnswer, type I130Move } from "@/lib/i130Moved";

const day = (iso: string) => formatAsOf(iso) ?? iso;

/** Where the waiting I-130s are held, one bar a quarter end: the service centers' part, then the field offices'. */
export function I130Moved({ move }: { move: I130Move }) {
  return (
    <section id={I130_MOVED_ID} aria-labelledby={`${I130_MOVED_ID}-h`} className="mt-6 max-w-3xl scroll-mt-24">
      <h3 id={`${I130_MOVED_ID}-h`} className="font-heading text-xl font-bold">
        {keepWhole(I130_MOVED_QUESTION)}
      </h3>{" "}
      <p className="mt-2 text-lg leading-relaxed">{keepWhole(i130MovedAnswer(move))}</p>{" "}
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-hidden="true">
        <span className="inline-flex items-center gap-2"><span className="size-3 border border-foreground bg-data-info" />{" "}Service centers{" "}</span>{" "}
        <span className="inline-flex items-center gap-2"><span className="size-3 border border-foreground bg-data-warn" />{" "}Field offices{" "}</span>
      </p>{" "}
      <ChartTips label="Waiting I-130s by where USCIS holds them">
        <ul className="mt-2 space-y-3">
          {move.quarters.map((q) => {
            const [c, f] = [q.centers / q.total, q.field / q.total];
            const words = `${day(q.quarterEnd)}: service centers ${formatInt(q.centers)} (${formatPercent(c, 0)}), field offices ${formatInt(q.field)} (${formatPercent(f, 0)})`;
            return (
              <li key={q.quarterEnd}>
                <span className="text-base font-bold">{day(q.quarterEnd)}{" "}</span>{" "}
                <span className="mt-1 flex h-7 w-full border-2 border-foreground bg-background" data-tip={words} aria-hidden="true">
                  <span className="h-full bg-data-info" style={{ width: `${c * 100}%` }} />
                  <span className="h-full bg-data-warn" style={{ width: `${f * 100}%` }} />
                </span>{" "}
                <span className="mt-1 block text-sm tabular-nums text-soft">
                  {`Service centers ${formatInt(q.centers)}, field offices ${formatInt(q.field)}`}{" "}
                </span>
              </li>
            );
          })}
        </ul>
      </ChartTips>{" "}
      <p className="mt-5 text-base font-bold">What comes next</p>{" "}
      <p className="mt-1 text-base leading-relaxed">
        The office decides it, with or without an interview. USCIS posts no time for the step after a move, so your office&apos;s own pace is the closest guide: how many it decides in a quarter, against how many it has waiting.
      </p>{" "}
      <ul className="mt-1">
        <li>
          <Link href="#offices" className="link inline-flex min-h-11 items-center">Find your office&apos;s count</Link>{" "}
        </li>{" "}
        <li>
          <Link href="/guides/which-uscis-office-has-your-case#when-uscis-gives-you-two-different-answers" className="link inline-flex min-h-11 items-center">USCIS told me two different places</Link>{" "}
        </li>{" "}
        <li>
          <Link href="/uscis-case-status" className="link inline-flex min-h-11 items-center">Get an email when your case changes</Link>{" "}
        </li>{" "}
        <li>
          <Link href="/guides/uscis-congressional-inquiry#after-congress-the-ombudsman-then-a-lawyer" className="link inline-flex min-h-11 items-center">Waited too long? Where a demand letter goes</Link>{" "}
        </li>
      </ul>
    </section>
  );
}
