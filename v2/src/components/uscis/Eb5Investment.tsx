import { KeepWhole } from "@/components/ui/keep-whole";
import { EB5_AMOUNTS, EB5_NOTICE } from "@/lib/eb5Investment";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** On a phone the cells sit closer, so both amounts fit whole. Important, since an article's own table rules outrank a class. */
const TIGHT = "min-[360px]:max-sm:px-2! max-[359px]:px-1!";

/** What an EB-5 investor has to put in, by the day the petition is filed: on the I-526 and I-526E pages. */
export function Eb5Investment() {
  const [before, now] = EB5_AMOUNTS;
  const usd = (n: number) => `$${formatInt(n)}`;
  const rows = [
    { name: "Most investments", was: before.standard, is: now.standard },
    { name: "A targeted employment area or an infrastructure project", was: before.targeted, is: now.targeted },
  ];
  return (
    <section id="investment" className="mt-12 scroll-mt-24" aria-labelledby="investment-title">
      <h2 id="investment-title" className={SECTION_TITLE}>
        <KeepWhole>How much does an EB-5 investor have to invest?</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed">
        <KeepWhole>{`At least ${usd(now.standard)} for a petition filed on or after ${longDate(now.from)}, or ${usd(now.targeted)} in a targeted employment area or an infrastructure project. The day the petition is filed decides which amount applies.`}</KeepWhole>
      </p>{" "}
      <table className="mt-4 w-full max-w-3xl border-collapse text-left text-base max-[359px]:text-sm!">
        <caption className="sr-only"><KeepWhole>{"The least an EB-5 investor can invest, by the day the petition is filed"}</KeepWhole></caption>
        <thead>
          <tr className="border-b-2 border-border align-bottom">
            <th scope="col" className={`py-2 pr-3 font-bold ${TIGHT}`}>Where the money goes{" "}</th>
            <th scope="col" className={`px-3 py-2 text-right font-bold ${TIGHT}`}>{`Filed through ${longDate(before.through)}`}{" "}</th>
            <th scope="col" className={`py-2 pl-3 text-right font-bold ${TIGHT}`}>{`Filed from ${longDate(now.from)}`}{" "}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-border">
              <th scope="row" className={`py-3 pr-3 font-normal ${TIGHT}`}>{r.name}{" "}</th>
              <td className={`whitespace-nowrap px-3 py-3 text-right tabular-nums ${TIGHT}`}>{usd(r.was)}{" "}</td>
              <td className={`whitespace-nowrap py-3 pl-3 text-right font-bold tabular-nums ${TIGHT}`}>{usd(r.is)}{" "}</td>
            </tr>
          ))}
        </tbody>
      </table>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">
        {`The law raises both amounts with prices every five years. These hold through ${longDate(now.through)}.`}
      </p>{" "}
      <p className="text-sm">
        <a href={EB5_NOTICE.href} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
          {EB5_NOTICE.label}
        </a>
      </p>
    </section>
  );
}
