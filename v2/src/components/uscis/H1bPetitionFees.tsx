import Link from "next/link";

import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDollars } from "@/lib/format";
import { H1B_FEE_ENTRY, H1B_FEE_RULES, h1bPetitionFees, type H1bEmployer, type H1bFees } from "@/lib/h1bPetitionFees";
import { FEE_SCHEDULE as S } from "@/lib/perm";

export const H1B_FEES_ID = "h1b-fees";

const EMPLOYERS: ReadonlyArray<{ id: H1bEmployer; label: string }> = [
  { id: "regular", label: "Over 25 employees" },
  { id: "small", label: "25 or fewer" },
  { id: "nonprofit", label: "Nonprofit, over 25" },
];
const PARTS: ReadonlyArray<{ id: Exclude<keyof H1bFees, "total">; label: string }> = [
  { id: "form", label: "Form I-129, on paper" },
  { id: "asylum", label: "Asylum Program Fee" },
  { id: "training", label: "Training fee (ACWIA)" },
  { id: "fraud", label: "Fraud prevention fee" },
];
const NEW = Object.fromEntries(EMPLOYERS.map((e) => [e.id, h1bPetitionFees(e.id, "new")])) as Record<H1bEmployer, H1bFees>;
const online = h1bPetitionFees("regular", "new", true).total;
const cell = "px-1 py-3 text-right tabular-nums sm:px-3";

/**
 * Every fee an H-1B petition carries, added up by the employer's size, under the I-129's own fee. The form page's facts
 * give the form's fee alone, which is less than a quarter of what most employers send. No amount is typed here.
 */
export function H1bPetitionFees() {
  const later = h1bPetitionFees("regular", "later-extension").total;
  const first = h1bPetitionFees("regular", "first-extension").total;
  return (
    <section id={H1B_FEES_ID} aria-labelledby="h1b-fees-h" className="mt-8 scroll-mt-24">
      <h3 id="h1b-fees-h" className="font-heading text-xl font-bold">
        <KeepWhole>What an H-1B petition costs in all</KeepWhole>
      </h3>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed">
        <KeepWhole>
          {`A first H-1B petition, or one from a new employer, costs an employer with more than 25 employees ${formatDollars(NEW.regular.total)} on paper or ${formatDollars(online)} online. The form's own fee is only part of it.`}
        </KeepWhole>
      </p>{" "}
      <ScrollBox cue label="H-1B petition fees by employer" className="mt-3 max-w-3xl">
        <table className="w-full border-collapse text-sm max-[359px]:[&_td]:px-0.5 max-[359px]:[&_th]:pr-1 sm:text-base" aria-labelledby="h1b-fees-h">
          <thead>
            <tr className="border-b-2 border-border">
              <th scope="col" className="py-2 pr-2 text-left align-bottom sm:px-3">Fee{" "}</th>
              {EMPLOYERS.map((e) => (
                <th key={e.id} scope="col" className="px-1 py-2 text-right align-bottom sm:px-3">{e.label}{" "}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PARTS.map((p) => (
              <tr key={p.id} className="border-b border-border">
                <th scope="row" className="py-3 pr-2 text-left font-semibold sm:px-3">{keepWhole(p.label)}{" "}</th>
                {EMPLOYERS.map((e) => (
                  <td key={e.id} className={cell}>{formatDollars(NEW[e.id][p.id])}{" "}</td>
                ))}
              </tr>
            ))}
            <tr className="border-t-2 border-border font-bold">
              <th scope="row" className="py-3 pr-2 text-left sm:px-3">In all{" "}</th>
              {EMPLOYERS.map((e) => (
                <td key={e.id} className={cell}>{formatDollars(NEW[e.id].total)}{" "}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </ScrollBox>{" "}
      <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-base leading-relaxed">
        <li>
          <b>Extending with the same employer:</b>{" "}
          {`no fraud prevention fee, so with more than 25 employees it's ${formatDollars(first)} on paper the first time. From the second extension there's no training fee either: ${formatDollars(later)}.`}
        </li>{" "}
        <li>
          <b>No training fee:</b>{" "}
          {"colleges and the nonprofits tied to them, primary and secondary schools, nonprofit and government research organizations, and nonprofits that train students in clinical work."}
        </li>{" "}
        <li>
          <b>{`${formatDollars(S.h1bMostlyVisaStaff)} more:`}</b>{" "}
          <KeepWhole>{"employers with 50 or more US employees, over half of them on H-1B or L-1. An amended petition that doesn't extend the stay is left out."}</KeepWhole>
        </li>{" "}
        <li>
          <b>Optional:</b>{" "}
          {`${formatDollars(S.i907I129)} for `}
          <Link href="/premium-processing" className="link">premium processing</Link>.
        </li>{" "}
        <li>
          <b>The $100,000 payment:</b>{" "}
          <KeepWhole>
            {`USCIS isn't collecting it as of ${formatAsOf(S.h1bReadIso)}. A federal court struck down its guidance on June 8, 2026, and USCIS says it still plans to collect if that order is lifted. It applied to workers outside the US without a valid H-1B visa, and to petitions asking USCIS to notify a consulate or a port of entry.`}
          </KeepWhole>
        </li>
      </ul>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">
        <KeepWhole>{"The employer can't pass the training fee on to the worker."}</KeepWhole>{" "}
        <Link href="/tools/job-change-check#h1b-transfer" className="link">
          <KeepWhole>Changing H-1B employers, step by step</KeepWhole>
        </Link>
      </p>{" "}
      <FinePrint summary="Where these come from" className="mt-2">
        <p>
          <KeepWhole>
            {`Amounts from USCIS's fee schedule (Form G-1055), edition ${S.edition}, and which are due from its page on H and L filing fees and the I-129's instructions, read ${formatAsOf(S.h1bReadIso)}. Employees are counted as full-time equivalents in the US, affiliates and subsidiaries included. Attorney fees aren't in it. USCIS can change a fee, so check its page before you file.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2 flex flex-wrap gap-x-4">
          <NewTabLink href={H1B_FEE_ENTRY} className="link inline-flex min-h-11 items-center"><KeepWhole>H-1B fees in USCIS&apos;s schedule</KeepWhole></NewTabLink>{" "}
          <NewTabLink href={H1B_FEE_RULES} className="link inline-flex min-h-11 items-center"><KeepWhole>{"USCIS's page on H and L filing fees"}</KeepWhole></NewTabLink>
        </p>
      </FinePrint>
    </section>
  );
}
