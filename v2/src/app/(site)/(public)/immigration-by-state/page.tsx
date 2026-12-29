/**
 * Every state's page: which USCIS offices and immigration courts serve it (/immigration-by-state/<state>). A list of
 * places with how many field offices serve each, from USCIS's list of ZIP codes.
 */
import type { Metadata } from "next";
import Link from "next/link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { PagePicture } from "@/components/ui/page-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { IMMIGRATION_STATES, IMMIGRATION_STATES_PATH, immigrationStatePath } from "@/lib/immigrationStates";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { servingOffices, SERVICE_AREAS_AS_OF, SERVICE_AREAS_SOURCE } from "@/lib/stateOffices";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { longDate } from "@convex/lib/months";

const TITLE = "Immigration Offices and Courts by State";
const DESCRIPTION =
  "Pick your state to see which USCIS field offices serve it, how long they take, its immigration courts and its asylum office.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: IMMIGRATION_STATES_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: IMMIGRATION_STATES_PATH },
  },
  "immigration-by-state",
);

const ANSWER = "Pick your state to see which USCIS field offices and immigration courts serve it, and how long they take.";

export default function ImmigrationByStatePage() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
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
      <ul className="mt-8 grid grid-cols-2 gap-x-6 gap-y-1 [&>*]:min-w-0 sm:grid-cols-3 lg:grid-cols-4">
        {IMMIGRATION_STATES.map((code) => {
          const n = servingOffices(code).length;
          return (
            <li key={code}>
              <Link href={immigrationStatePath(code)} className="link flex min-h-11 flex-col justify-center py-1 font-semibold">
                {US_STATE_NAMES[code]}
              </Link>{" "}
              <span className="block text-sm text-muted-foreground">{`${n} field ${n === 1 ? "office" : "offices"}`}</span>{" "}
            </li>
          );
        })}
      </ul>{" "}
      <p className="mt-6 max-w-3xl text-sm text-muted-foreground">
        Offices are counted from{" "}
        <a href={SERVICE_AREAS_SOURCE} target="_blank" rel="noopener noreferrer" className="link">
          <KeepWhole>{`USCIS's list of ZIP codes`}</KeepWhole>
        </a>
        {` dated ${longDate(SERVICE_AREAS_AS_OF)}.`}
      </p>{" "}
      <DataProvenance datasets={["uscis-n400-offices", "uscis-posted-times"]} className="mt-10" />
    </div>
  );
}
