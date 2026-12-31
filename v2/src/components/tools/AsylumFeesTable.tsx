import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ANNUAL_FEE } from "@/lib/asylumClock";
import { FEE_SCHEDULE } from "@convex/lib/perm/calculators/greenCardFees";
import { longDate } from "@convex/lib/months";

/** What an asylum applicant pays USCIS, from the one fee record (greenCardFees.ts) and the annual fee's notice. */
export function AsylumFeesTable() {
  const f = FEE_SCHEDULE;
  const renewal = (filing: number) => `$${filing + f.i765AsylumRenewalAdded}`;
  const rows = [
    { what: "Asylum application (Form I-589)", fee: `$${f.i589Filing}`, note: "The principal applicant only, when filing." },
    { what: "Each year the application is pending", fee: `$${ANNUAL_FEE.dollars}`, note: "The principal applicant only, after USCIS's notice. Paid online.", more: { href: "/tools/annual-asylum-fee", label: "When it's due and how to pay" } },
    { what: "First work permit (Form I-765)", fee: `$${f.i765AsylumFirst}`, note: "Each person who applies." },
    {
      what: "Work permit renewal",
      fee: `${renewal(f.i765Paper)} on paper, ${renewal(f.i765Online)} online`,
      note: `The filing fee, $${f.i765Paper} on paper or $${f.i765Online} online, and $${f.i765AsylumRenewalAdded} more, paid separately.`,
    },
  ];
  return (
    <div className="mt-4 max-w-3xl">
      <table className="w-full text-left text-base">
        <caption className="sr-only">What an asylum applicant pays USCIS{" "}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            <th scope="col" className="py-2 pr-4 font-bold">For{" "}</th>
            <th scope="col" className="w-32 py-2 font-bold sm:w-56">Fee{" "}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.what} className="border-b border-border align-top">
              <th scope="row" className="py-3 pr-4 font-normal">
                <b className="block font-bold"><KeepWhole>{r.what}</KeepWhole></b>{" "}
                <span className="block text-sm text-soft"><KeepWhole>{r.note}</KeepWhole>{" "}</span>
                {"more" in r && r.more ? (
                  <IntentLink href={r.more.href} className="link inline-flex min-h-11 items-center text-base font-semibold">
                    {r.more.label}
                  </IntentLink>
                ) : null}{" "}
              </th>
              <td className="py-3 font-bold tabular-nums">{r.fee}{" "}</td>
            </tr>
          ))}
        </tbody>
      </table>{" "}
      <p className="mt-3 text-sm leading-relaxed text-soft">
        <KeepWhole>{`Fiscal year ${ANNUAL_FEE.fiscalYear} fees, from `}</KeepWhole>
        <a href={f.source} target="_blank" rel="noopener noreferrer" className="link">
          <KeepWhole>{`USCIS's fee schedule (Form G-1055, ${f.edition} edition)`}</KeepWhole>
        </a>
        <KeepWhole>{`, read on ${longDate(f.asylumReadIso)}. The ${"$"}${f.i589Filing}, ${"$"}${ANNUAL_FEE.dollars}, ${"$"}${f.i765AsylumFirst} and ${"$"}${f.i765AsylumRenewalAdded} can't be waived. Members of the Ms. L. settlement class don't pay the two application fees.`}</KeepWhole>
      </p>
    </div>
  );
}
