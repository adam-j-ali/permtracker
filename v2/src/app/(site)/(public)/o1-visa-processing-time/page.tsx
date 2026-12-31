import { VisaClassPage, visaClassMetadata } from "@/components/uscis/VisaClassPage";
import { withSocialCard } from "@/lib/socialCard";
import { O1_PAGE } from "@/lib/visaClasses";

export const metadata = withSocialCard(visaClassMetadata(O1_PAGE), "o1-visa-processing-time");

// USCIS posts about once a month and the posted-times loader runs twice a day, expiring this page when it loads a
// posting (/api/revalidate-uscis-times); a day bounds it otherwise, for State's monthly visas too.
export const revalidate = 86400;

export default function Page() {
  // Called, not drawn as an async element, so the page renders whole in one pass.
  return VisaClassPage({ def: O1_PAGE });
}
