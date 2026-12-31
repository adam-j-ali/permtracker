import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { FAMILY_PAROLE } from "@/lib/consular/facts";
import { formatAsOf } from "@/lib/dolFormat";
import { andWords } from "@convex/lib/format";

const F = FAMILY_PAROLE;
const day = (iso: string) => formatAsOf(iso) ?? iso;

export const FAMILY_PAROLE_ID = "family-reunification-parole";
export const FAMILY_PAROLE_QUESTION = "Did family reunification parole end?";
export const FAMILY_PAROLE_ANSWER = `Yes. DHS ended it on ${day(F.since)} for people from ${andWords(F.countries)}. If USCIS received your properly filed I-485 by that day, the notice doesn't end your parole.`;

/** DHS's end of family reunification parole, on the page its beneficiaries' I-130s are read on. */
export function FamilyParoleEnded() {
  return (
    <section id={FAMILY_PAROLE_ID} aria-labelledby={`${FAMILY_PAROLE_ID}-h`} className="mt-10 max-w-3xl scroll-mt-24">
      <h3 id={`${FAMILY_PAROLE_ID}-h`} className="font-heading text-xl font-bold">{FAMILY_PAROLE_QUESTION}</h3>{" "}
      <p className="mt-2 text-lg leading-relaxed">{keepWhole(FAMILY_PAROLE_ANSWER)}</p>{" "}
      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
        <li>
          Everyone else still in their first parole period gets a letter or a notice in their USCIS account, and parole ends {F.noticeDays} days from the date on it. Work permits based on the parole are revoked too.
        </li>{" "}
        <li>
          <KeepWhole>{"With an I-485 filed in time, parole lasts until the date on your I-94 or the I-485's decision, whichever is sooner."}</KeepWhole>
        </li>{" "}
        <li>
          <KeepWhole>{"The notice is about parole. Nothing in it takes back an approved I-130."}</KeepWhole>
        </li>{" "}
        <li>{F.court}</li>
      </ul>{" "}
      <p className="mt-2 text-base">
        <NewTabLink href={F.source.url} className="min-h-11">{F.source.label}</NewTabLink>{" "}
        <span className="text-sm text-muted-foreground">{`Last checked ${day(F.checked)}.`}</span>
      </p>
    </section>
  );
}
