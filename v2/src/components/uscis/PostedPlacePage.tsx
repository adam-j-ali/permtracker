import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import ShareButtons from "@/components/content/ShareButtons";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { PostedFormsTable } from "@/components/uscis/PostedFormsTable";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CrumbData } from "@/components/seo/CrumbData";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FORM_PAGES } from "@/lib/uscisForms";
import { SERVICE_CENTERS_PATH } from "@/lib/serviceCenters";
import { officeKey, POSTED_PLACES, type UscisOffice } from "@/lib/uscisOffices";
import { followChoices } from "@convex/lib/postedAlerts";
import { PagePicture } from "@/components/ui/page-picture";

const INDEX = "/i485-by-field-office";

/** Each posted-only place's title (45 characters at most, the site's name follows), description and what it does. */
export const POSTED_PLACE_WORDS: Readonly<Record<string, { title: string; description: string; does: string }>> = {
  SCD: {
    title: "USCIS Service Center Processing Times",
    description: "The one processing time USCIS posts for all its service centers together, form by form, with the posting date.",
    does: "Service Center Operations is USCIS's name for its service centers together. USCIS posts one time for all of them, form by form.",
  },
  IPO: {
    title: "Immigrant Investor Program Office Times",
    description: "USCIS's posted processing times for EB-5 investor petitions at its Immigrant Investor Program Office.",
    does: "The Immigrant Investor Program Office decides EB-5 investor cases.",
  },
  EFC: {
    title: "Eastern Forms Center I-407 Times",
    description: "USCIS's posted processing time for Form I-407, giving up a green card, at its Eastern Forms Center.",
    does: "The Eastern Forms Center handles Form I-407, the record of giving up a green card.",
  },
  IOP: {
    title: "Refugee and International Operations Times",
    description: "What USCIS posts for Form I-730, the refugee and asylee relative petition, at Refugee and International Operations.",
    does: "Refugee and International Operations handles Form I-730, a refugee's or asylee's petition for a spouse or child.",
  },
};

/** A place USCIS posts times for that decides no I-485s by office: its forms, as posted, and where to go next. */
export async function PostedPlacePage({ place }: { place: UscisOffice }) {
  const posted = await getUscisPosted();
  const rows = posted
    ? posted.newest
        .filter((r) => officeKey(r.office) === place.code)
        .sort((a, b) => a.form.localeCompare(b.form, "en", { numeric: true }) || a.subtype.localeCompare(b.subtype))
    : [];
  const forms = [...new Set(rows.map((r) => r.form))];
  const follows = followChoices(rows.filter((r) => r.posted !== null).map((r) => r.form));
  const path = `${INDEX}/${place.slug}`;
  const words = POSTED_PLACE_WORDS[place.code]!;
  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-6 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={path} name={place.name} />
      <header>
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>{place.name}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {posted && rows.length > 0
            ? keepWhole(
                `USCIS's ${formatAsOf(posted.published)} posting lists ${formatInt(forms.length)} ${forms.length === 1 ? "form" : "forms"} here: ${forms.join(", ")}.`,
              )
            : "USCIS lists no posted time here in its newest posting."}
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
          <KeepWhole>{words.does}</KeepWhole>
        </p>{" "}
        <p className="mt-1">
          <IntentLink href="/uscis-case-status" className="link inline-flex min-h-11 items-center font-bold">
            Is your case here? Get an email when it changes
          </IntentLink>
        </p>{" "}
        <div className="mt-4">
          <ShareButtons title={place.name} url={path} />
        </div>
      </header>{" "}
      {posted && rows.length > 0 ? (
        <section id="every-form" className="mt-10 scroll-mt-24" aria-labelledby="every-form-h">
          <h2 id="every-form-h" className={SECTION_TITLE}>
            Every form USCIS times here
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base text-muted-foreground">
            {`The time within which USCIS finished 8 cases in 10, as of its ${formatAsOf(posted.published)} posting.`}
          </p>{" "}
          <PostedFormsTable rows={rows} label={`Every form USCIS times at ${place.name}`} />{" "}
          <p className="mt-3 text-base">
            {FORM_PAGES.filter((p) => forms.includes(p.form)).map((p) => (
              <Fragment key={p.slug}>
                <IntentLink href={`/uscis-processing-times/${p.slug}`} className="link mr-4 inline-flex min-h-11 items-center">
                  <KeepWhole>{`${p.form} times`}</KeepWhole>
                </IntentLink>{" "}
              </Fragment>
            ))}
          </p>{" "}
          {follows.length > 0 ? (
            <PostedFollowForm form={follows[0]!} choices={follows} source="uscis-place-page" className="mt-5 max-w-3xl border-2 border-border bg-card p-5" />
          ) : null}
        </section>
      ) : null}{" "}
      <p className="mt-8 text-base">
        <span className="text-muted-foreground">Other places: </span>
        {POSTED_PLACES.filter((o) => o.code !== place.code).map((o) => (
          <Fragment key={o.code}>
            <IntentLink href={`${INDEX}/${o.slug}`} className="link mr-4 inline-flex min-h-11 items-center">
              {o.name}
            </IntentLink>{" "}
          </Fragment>
        ))}
        <IntentLink href={INDEX} className="link mr-4 inline-flex min-h-11 items-center font-bold">
          Every office
        </IntentLink>{" "}
        {place.code === "SCD" ? (
          <IntentLink href={SERVICE_CENTERS_PATH} className="link inline-flex min-h-11 items-center font-bold">
            Which service center has your case
          </IntentLink>
        ) : null}
      </p>{" "}
      <DataProvenance datasets={["uscis-posted-times"]} />
    </div>
  );
}
