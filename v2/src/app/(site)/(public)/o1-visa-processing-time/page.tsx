import type { Metadata } from "next";
import Link from "next/link";

import { PostedTimePage } from "@/components/uscis/PostedTimePage";
import { keepWhole } from "@/components/ui/keep-whole";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import { O1, o1Faqs, o1Lead } from "@/lib/o1Visa";
import { openGraphBase } from "@/lib/openGraphBase";
import { officeTimes } from "@/lib/postedOffices";
import { withSocialCard } from "@/lib/socialCard";

/**
 * "How long does an O-1 visa take?" The petition is Form I-129, and USCIS posts one time for its O category (O-1 and
 * O-2 together) on its processing-times page: the time within which it finished 80% of the O petitions it decided over
 * the past six months. The page answers with that time at each office posting it now and its date, every posting
 * since March 2022 office by office (the California and Vermont Service Centers until July 2025, Service Center
 * Operations since), and premium processing's time from USCIS's own premium processing page.
 */

const PATH = "/o1-visa-processing-time";
const NAME = "O-1 visa processing time";
const TITLE = "O-1 Visa Processing Time, Regular and Premium";
const DESCRIPTION =
  "How long an O-1 petition takes at USCIS: its posted time for O petitions, every posting at each service center, and premium processing's 15 business days.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-processing-times",
);

// USCIS posts about once a month and the posted-times loader runs twice a day, expiring this page when it loads a
// posting (/api/revalidate-uscis-times); a day bounds it otherwise.
export const revalidate = 86400;

const NEXT = [
  { href: "/guides/o-1b-visa", label: "What an O-1B is: the O-1 for the arts, film and TV" },
  { href: "/uscis-processing-times/i-129", label: "Every I-129 category's posted time, and USCIS's quarterly median" },
  { href: "/self-petition", label: "From O-1 to EB-1A: the green card you file yourself" },
  { href: "/uscis-case-status", label: "Track your own O-1 receipt, with an email when it moves" },
  { href: "/uscis-rfe-rates", label: "How often USCIS asks O petitions for more evidence" },
  { href: "/tools/uscis-case-inquiry?form=I-129", label: "Your own I-129 on the calendar, and the day you can ask USCIS" },
] as const;

export default async function O1VisaProcessingTimePage() {
  // Throws on a failed read, so the page keeps its last good render rather than showing no posting.
  const { newest, readings } = await getPostedReadings(O1.posted.form, O1.posted.subtype);
  const times = officeTimes(readings, newest);
  return (
    <PostedTimePage
      path={PATH}
      name={NAME}
      subject={O1}
      times={times}
      lead={o1Lead(times)}
      faqs={o1Faqs(times)}
      meaningAfter={
        <p>
          {keepWhole("An approved petition isn't the visa itself. From abroad, you still apply for the O-1 visa at a US consulate:")}{" "}
          <Link href="/visa-wait-times" className="link">
            the interview wait at each consulate
          </Link>
          .
        </p>
      }
      next={NEXT}
      datasets={["uscis-posted-times"]}
    />
  );
}
