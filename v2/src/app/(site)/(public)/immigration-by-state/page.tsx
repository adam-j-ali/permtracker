/**
 * Every state's page: which USCIS offices and immigration courts serve it (/immigration-by-state/<state>). A list of
 * places with how many field offices serve each, from USCIS's list of ZIP codes, and how many immigration courts
 * EOIR's case file lists in it. A state is found by its name, its postal code or an office that serves it.
 */
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { BarRowsSearch } from "@/components/data/BarRowsSearch";
import { PagePicture } from "@/components/ui/page-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { ZipSection } from "@/components/uscis/ZipSection";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { courtsWaitingIn, IMMIGRATION_STATES, IMMIGRATION_STATES_PATH, immigrationStatePath } from "@/lib/immigrationStates";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { servingOffices, SERVICE_AREAS_AS_OF, SERVICE_AREAS_SOURCE } from "@/lib/stateOffices";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { longDate } from "@convex/lib/months";

const TITLE = "Find Your USCIS Field Office by ZIP or State";
const DESCRIPTION =
  "Type your ZIP code for your USCIS field office and its wait times, or pick your state for its offices and immigration courts.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: IMMIGRATION_STATES_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: IMMIGRATION_STATES_PATH },
  },
  "immigration-by-state",
);

const ANSWER = "Type your ZIP code to find your USCIS field office, or pick your state for its offices, immigration courts and wait times.";

const FAQS = [
  {
    q: "Which USCIS field office is mine?",
    a: "USCIS picks it by the ZIP code where you live. Type yours in the box on this page to see the office, the times it posts and your asylum office, from USCIS's own list of ZIP codes. The notice for your interview names it too.",
  },
  {
    q: "Can I choose a different field office?",
    a: "The office follows your address. If you move, tell USCIS your new address, and check which office serves it.",
  },
];

// The court counts are read; EOIR's file changes monthly.
export const revalidate = 86400;

const counted = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

export default async function ImmigrationByStatePage() {
  const courtsDoc = await getEoirCourts().catch(softFail("immigration-by-state/courts", undefined));
  const states = IMMIGRATION_STATES.map((code) => {
    const offices = servingOffices(code);
    const officeWords = counted(offices.length, "field office");
    // A state with no court, or a failed court read, says nothing about courts.
    const courts = courtsDoc ? courtsWaitingIn(courtsDoc, code).length : 0;
    const courtWords = courts > 0 ? counted(courts, "court") : null;
    return { code, name: US_STATE_NAMES[code]!, href: immigrationStatePath(code), offices, officeWords, courtWords };
  });
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(FAQS)} />
      <header className="max-w-3xl">
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>Immigration offices and courts by state</KeepWhole>
        </h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{ANSWER}</KeepWhole>
        </p>{" "}
        <AnswerShare line={ANSWER} path={IMMIGRATION_STATES_PATH} />
      </header>{" "}
      <ZipSection />{" "}
      <div className="mt-8">
        <BarRowsSearch
          label="Find your state"
          placeholder="Texas or Houston"
          noun="states and territories"
          listLabel="Field offices that serve each matching state"
          rows={states.map((s) => ({
            key: s.code,
            href: s.href,
            label: <IntentLink href={s.href} className="link">{s.name}</IntentLink>,
            sub: s.courtWords ?? undefined,
            value: s.offices.length,
            text: s.officeWords,
            tone: "blue" as const,
            find: [s.name, s.code, ...s.offices.flatMap((o) => [o.name, o.city])].join(" "),
          }))}
        >
          <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-1 [&>*]:min-w-0 sm:grid-cols-3 lg:grid-cols-4">
            {states.map((s) => (
              <li key={s.code}>
                <IntentLink href={s.href} className="link flex min-h-11 flex-col justify-center py-1 font-semibold">
                  {s.name}
                </IntentLink>{" "}
                <span className="block text-sm text-muted-foreground">
                  {s.courtWords ? `${s.officeWords}, ${s.courtWords}` : s.officeWords}
                </span>{" "}
              </li>
            ))}
          </ul>
        </BarRowsSearch>
      </div>{" "}
      <p className="mt-6 max-w-3xl text-sm text-muted-foreground">
        Offices are counted from{" "}
        <a href={SERVICE_AREAS_SOURCE} target="_blank" rel="noopener noreferrer" className="link">
          <KeepWhole>{`USCIS's list of ZIP codes`}</KeepWhole>
        </a>
        {` dated ${longDate(SERVICE_AREAS_AS_OF)}.`}
      </p>{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>Questions about field offices</h2>{" "}
        <FaqList items={FAQS} />
      </section>{" "}
      <DataProvenance datasets={["eoir-courts"]} className="mt-10" />
    </div>
  );
}
