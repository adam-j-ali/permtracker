import { LoadingPage } from "@/components/ui/loading-page";

import { CompareLoading } from "./CompareShell";

/**
 * What picking a pair to compare shows at once: the page's own heading and the comparison's outline
 * (CompareShell.tsx). The page renders per request (the pair is in the address) and never calls notFound(), so this
 * boundary can't turn a missing page into a soft 404.
 */
export default function Loading() {
  return (
    <LoadingPage>
      <CompareLoading />
    </LoadingPage>
  );
}
