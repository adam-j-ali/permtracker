import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";

import { GroupIndexPage, groupIndexMetadata } from "@/components/groups/GroupPages";
import { CitedBy } from "@/components/press/CitedBy";
import { withSocialCard } from "@/lib/socialCard";

/** PERM by country: the index. See components/groups/GroupPages.tsx. */

export const revalidate = 86400;

export const metadata: Metadata = withSocialCard(groupIndexMetadata("country"), "perm-countries");

export default function Page() {
  return (
    <GroupIndexPage
      kind="country"
      cited={
        <>
          <p className="mt-3 text-base">
            <IntentLink href="/perm-by-the-numbers#visas" className="link inline-flex min-h-11 items-center">
              Which visa PERM workers held
            </IntentLink>
          </p>{" "}
          <CitedBy path="/perm-countries" />
        </>
      }
    />
  );
}
