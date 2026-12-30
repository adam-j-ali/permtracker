import { LoadingPage } from "@/components/ui/loading-page";

import { SponsorFinderLoading } from "./SponsorFinderShell";

/**
 * What a tap on a link to /sponsor-finder, or a submitted search, shows at once: the page's own heading and the outline
 * of its form and list (SponsorFinderShell.tsx). The page renders per request (it reads the search from the address)
 * and never calls notFound(), so this boundary can't turn a missing page into a soft 404.
 */
export default function Loading() {
  return (
    <LoadingPage>
      <SponsorFinderLoading />
    </LoadingPage>
  );
}
