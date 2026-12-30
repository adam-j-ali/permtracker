import { LoadingPage } from "@/components/ui/loading-page";

import { WageLevelsLoading } from "./WageLevelsShell";

/**
 * What a tap on a link to /tools/wage-levels shows at once: the page's own heading and the tool's outline
 * (WageLevelsShell.tsx). The page renders per request (a job and state can come in the address) and never calls
 * notFound(), so this boundary can't turn a missing page into a soft 404.
 */
export default function Loading() {
  return (
    <LoadingPage>
      <WageLevelsLoading />
    </LoadingPage>
  );
}
