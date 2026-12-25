import Link from "next/link";

import { BarRows } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import { DECISION_LETTERS_ID, decisionLetters, LETTERS_CAUTION, lettersIntro, lettersLine, type DecisionLettersDoc } from "@/lib/decisionLetters";
import { formatInt } from "@/lib/format";
import type { SampleRfeDoc } from "@/lib/rfeSample";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** A form's decisions by the letters on the receipt, the most decided first; every form together when none is picked. */
export function DecisionLetters({ doc, rfe, form, className = "" }: { doc: DecisionLettersDoc | null; rfe: SampleRfeDoc | null; form: string | null; className?: string }) {
  const got = decisionLetters(doc, rfe, form);
  if (!got) return null;
  return (
    <section id={DECISION_LETTERS_ID} aria-labelledby="letters-title" className={`scroll-mt-24 ${className}`}>
      <h2 id="letters-title" className={SECTION_TITLE}>
        <KeepWhole>{form ? `${form} decisions by the letters on the receipt` : "Decisions by the letters on the receipt"}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>{lettersIntro(got)}</KeepWhole>
        {form ? null : " Pick a form to see how many of each were approved."}
      </p>{" "}
      <BarRows
        inline
        className="mt-5 max-w-4xl"
        label={`${form ? `${form} decisions` : "Decisions"} by the letters on the receipt`}
        rows={got.rows.map((r) => ({
          key: r.letters,
          label: `${r.letters}: ${r.name}`,
          sub: lettersLine(r),
          value: r.decided,
          text: `${formatInt(r.decided)} decided`,
          tone: "blue",
        }))}
      />{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        <KeepWhole>{`From the receipt numbers we check on USCIS's Case Status page. ${LETTERS_CAUTION}`}</KeepWhole>
      </p>{" "}
      <p>
        <Link href="/guides/which-uscis-office-has-your-case" className="link inline-flex min-h-11 items-center font-bold">
          Which USCIS office has your case
        </Link>
      </p>
    </section>
  );
}
