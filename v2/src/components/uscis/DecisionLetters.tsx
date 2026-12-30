import { IntentLink } from "@/components/ui/intent-link";

import { BarRows } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SectionFold } from "@/components/ui/section-fold";
import { DECISION_LETTERS_ID, decisionLetters, LETTERS_CAUTION, lettersIntro, lettersLine, type DecisionLettersDoc } from "@/lib/decisionLetters";
import { formatInt, formatShareOf } from "@/lib/format";
import type { SampleRfeDoc } from "@/lib/rfeSample";

/** A set of letters holding more than this share of a form's decisions is the whole story. */
const NEARLY_ALL = 0.998;

/** A form's decisions by the letters on the receipt, the most decided first; every form together when none is picked. */
export function DecisionLetters({ doc, rfe, form, className = "" }: { doc: DecisionLettersDoc | null; rfe: SampleRfeDoc | null; form: string | null; className?: string }) {
  const got = decisionLetters(doc, rfe, form);
  if (!got) return null;
  // Where one set of letters carries nearly every decision, a comparison of offices has nothing to compare.
  const total = got.rows.reduce((n, r) => n + r.decided, 0);
  if (form && total > 0 && got.rows[0]!.decided / total > NEARLY_ALL) return null;
  return (
    <section id={DECISION_LETTERS_ID} aria-labelledby="letters-title" className={`scroll-mt-24 ${className}`}>
      <SectionFold
        headingId="letters-title"
        title={<KeepWhole>{form ? `${form} decisions by the letters on the receipt` : "Decisions by the letters on the receipt"}</KeepWhole>}
        line={`${got.rows[0]!.letters} has the most, ${formatInt(got.rows[0]!.decided)} decided`}
      >
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>{lettersIntro(got)}</KeepWhole>
        {form ? null : " Pick a form to see how many of each were approved."}
      </p>{" "}
      {form ? (
        <BarRows
          inline
          className="mt-5 max-w-4xl"
          max={100}
          label={`Share of ${form} decisions approved, by the letters on the receipt`}
          rows={got.rows.map((r) => ({
            key: r.letters,
            label: `${r.letters}: ${r.name}`,
            sub: lettersLine(r),
            value: r.share?.shown ? (r.approved / r.decided) * 100 : null,
            nullText: "Too few",
            text: r.share?.shown ? `${formatShareOf(r.approved, r.decided)} approved` : "",
            tone: "green",
          }))}
        />
      ) : (
        <ul className="mt-5 max-w-3xl space-y-3">
          {got.rows.map((r) => (
            <li key={r.letters}>
              <p className="font-bold">{`${r.letters}: ${r.name}, ${formatInt(r.decided)} decided `}</p>{" "}
              <p className="text-base">{lettersLine(r)}</p>
            </li>
          ))}
        </ul>
      )}{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        <KeepWhole>{`From our large sample of USCIS receipts. ${LETTERS_CAUTION}`}</KeepWhole>
      </p>{" "}
      <p>
        <IntentLink href="/guides/which-uscis-office-has-your-case" className="link inline-flex min-h-11 items-center font-bold">
          Which USCIS office has your case
        </IntentLink>
      </p>
      </SectionFold>
    </section>
  );
}
