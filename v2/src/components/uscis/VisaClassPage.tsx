/**
 * A visa class's own processing time page (src/lib/visaClasses.ts): USCIS's posted time for each of its rows and premium
 * processing through the posted-time page part, then what else the figures hold for the class. Each route is a page.tsx
 * of a few lines that names its definition.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";

import { PostedTimePage } from "@/components/uscis/PostedTimePage";
import { CompareRows, EvidenceRequests, VisasIssued, YourReceiptSection } from "@/components/uscis/VisaClassSections";
import { keepWhole } from "@/components/ui/keep-whole";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import { openGraphBase } from "@/lib/openGraphBase";
import { officeTimes } from "@/lib/postedOffices";
import { postedFaqs, postedLead, postedRowsLead } from "@/lib/postedTimePage";
import { withSocialCard } from "@/lib/socialCard";
import type { VisaClassPageDef } from "@/lib/visaClasses";
export function visaClassMetadata(def: VisaClassPageDef): Metadata {
  return withSocialCard(
    {
      title: def.title,
      description: def.description,
      alternates: { canonical: def.path },
      openGraph: { ...openGraphBase, title: `${def.title} | PERM Tracker`, description: def.description, url: def.path },
    },
    "uscis-processing-times",
  );
}

export async function VisaClassPage({ def }: { def: VisaClassPageDef }) {
  // Throws on a failed read, so the page keeps its last good render rather than showing no posting.
  const read = await Promise.all(def.rows.map((r) => getPostedReadings(r.posted.form, r.posted.subtype)));
  const [first, ...also] = def.rows.map((subject, i) => ({ subject, times: officeTimes(read[i]!.readings, read[i]!.newest) }));
  const { subject, times } = first!;
  const several = also.length > 0;
  // Awaited here, not drawn as async elements, so the page renders whole in one pass.
  const sections = await Promise.all([CompareRows({ def, first: times }), VisasIssued({ def }), EvidenceRequests({ def }), YourReceiptSection({ def })]);
  return (
    <PostedTimePage
      path={def.path}
      name={def.name}
      subject={subject}
      times={times}
      also={also}
      lead={several ? postedRowsLead([first!, ...also]) : postedLead(times, subject)}
      // The first row answers every question; each other row answers how long it takes.
      faqs={[...postedFaqs(times, subject), ...also.flatMap((r) => (r.times ? postedFaqs(r.times, r.subject).slice(0, 1) : []))]}
      afterHistory={sections.map((section, i) => (
        <Fragment key={i}>
          {section}{" "}
        </Fragment>
      ))}
      meaningAfter={
        <p>
          {keepWhole(def.after.words)}{" "}
          <Link href={def.after.href} className="link">
            {keepWhole(def.after.link)}
          </Link>
          .
          {def.after.source ? (
            <>
              {" "}
              <a href={def.after.source.href} target="_blank" rel="noopener noreferrer" className="link">
                {keepWhole(def.after.source.label)}
              </a>
              .
            </>
          ) : null}
        </p>
      }
      next={def.next}
      datasets={["uscis-posted-times", ...(def.visas ? ["niv-issuances"] : []), ...(def.rfe ? ["uscis-rfe"] : [])]}
    />
  );
}
