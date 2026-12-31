import { IntentLink } from "@/components/ui/intent-link";

import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CaveatBox } from "@/components/ui/note";
import { ASYLUM_OFFICES, asylumOfficeLabel, SAN_ANTONIO_ALERT, SAN_ANTONIO_NOTE } from "@/lib/asylumOffices";
import { formatInt, formatShare } from "@/lib/format";

/** Read Dec 23 2026; USCIS last reviewed it Oct 27 2026. */
const USCIS_ASYLUM_QUESTIONS_PAGE =
  "https://www.uscis.gov/humanitarian/refugees-and-asylum/asylum/affirmative-asylum-frequently-asked-questions/questions-and-answers-affirmative-asylum-eligibility-and-applications";

const USCIS_ASYLUM_OFFICES_PAGE =
  "https://www.uscis.gov/about-us/organization/directorates-and-program-offices/refugee-asylum-and-international-operations-directorate-raio";

/**
 * How USCIS's asylum offices decided the I-589s they finished in a quarter. The workbook's own notes say what each
 * column holds (quarterly_all_forms, the I-589's footnote, the same in every quarter from FY2024 Q1): applications filed
 * with USCIS only, "denied" includes the ones sent to an immigration judge, and dismissals and other endings are in the
 * total alone.
 */
export function AsylumOffices({ quarter, granted, refused, completed }: { quarter: string; granted: number; refused: number; completed: number }) {
  const decided = granted + refused;
  if (decided <= 0) return null;
  const other = completed - decided;
  return (
    <PageSection id="asylum-offices" title="How asylum offices decided">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`In ${quarter}, USCIS granted asylum in ${formatShare(granted / decided)} of the I-589s it decided: it granted ${formatInt(granted)}, and denied ${formatInt(refused)} or sent them to an immigration judge.${
            other > 0 ? ` Another ${formatInt(other)} ended some other way, such as a dismissal, and aren't in that share.` : ""
          }`}
        </KeepWhole>
      </p>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        USCIS counts a case sent to a judge as denied and doesn&apos;t publish the two apart. The judge holds a new hearing and makes a
        separate decision.
      </p>{" "}
      <CaveatBox className="mt-4 max-w-3xl">
        <KeepWhole>
          {"Since July 28, 2026, an asylum officer can send a case to a judge without interviewing the person first, cases already waiting included. "}
        </KeepWhole>
        <IntentLink href="/guides/asylum-sent-to-court-without-an-interview" className="link">
          What the rule changes, and what you can still send
        </IntentLink>
      </CaveatBox>{" "}
      <h3 className="mt-6 font-heading text-lg font-bold">The asylum offices</h3>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        The figures above are all offices together, and each office&apos;s own, up to the end of 2024, are further down. Where an office sits in another city, that city is in brackets.
      </p>{" "}
      <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-base sm:grid-cols-2 lg:grid-cols-3">
        {ASYLUM_OFFICES.map((o) => (
          <li key={o.id}>{asylumOfficeLabel(o)} </li>
        ))}
      </ul>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>{`${SAN_ANTONIO_NOTE} USCIS has published no counts for San Antonio.`}</KeepWhole>{" "}
        <a href={SAN_ANTONIO_ALERT} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
          USCIS&apos;s alert of June 5, 2026 (opens in a new tab)
        </a>
      </p>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        <a href={USCIS_ASYLUM_OFFICES_PAGE} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
          USCIS&apos;s list of its asylum offices (opens in a new tab)
        </a>
      </p>{" "}
      <div id="ask" className="scroll-mt-24">
        <h3 className="mt-6 font-heading text-lg font-bold">How to ask about your own asylum case</h3>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          <KeepWhole>
            {"Write to the asylum office that has your case, or go there in person. USCIS posts no processing time for the I-589, so there's no day you have to wait for. In a letter, put your A-Number, your legal name (and the name on the application, if it's different), your date of birth, and the date and place of your interview if you've had one."}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          The receipt number USCIS mailed you also shows the case&apos;s status{" "}
          <IntentLink href="/uscis-case-status" className="link">
            in our receipt lookup
          </IntentLink>
          .
        </p>{" "}
        <p className="max-w-3xl text-base leading-relaxed text-soft">
          <a href={USCIS_ASYLUM_QUESTIONS_PAGE} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
            USCIS&apos;s own answer (opens in a new tab)
          </a>
        </p>
      </div>
    </PageSection>
  );
}
