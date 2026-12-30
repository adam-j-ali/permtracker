import { uscisPublic } from "@/lib/uscis/torchClient";
import { LoadingPage } from "@/components/ui/loading-page";

import { UscisStatusLoading } from "./UscisStatusShell";

/**
 * What a tap on a link to /uscis-case-status, or a submitted number, shows at once: the page's own heading, intro and
 * form, and the answer's place (UscisStatusShell.tsx). The page renders per request (it reads the number from the
 * address) and never calls notFound(), so this boundary can't turn a missing page into a soft 404.
 */
export default function UscisCaseStatusLoading() {
  return (
    <LoadingPage>
      <UscisStatusLoading live={uscisPublic()} />
    </LoadingPage>
  );
}
