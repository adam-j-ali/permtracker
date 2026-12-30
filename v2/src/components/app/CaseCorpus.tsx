import type { ReactNode } from "react";

import { getAppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { softFail } from "@/lib/softRead";

import { CaseCorpusProvider } from "./CaseCorpusProvider";

/**
 * DOL's figures for every estimate below it (useCaseStepEstimate), read once on the server. A page that dates a PERM or
 * a wage request sits inside this: without it those estimates are silently missing, never wrong. A read that fails
 * withholds them and records `page`; everything else on the page still draws.
 */
export async function CaseCorpus({ page, stream = false, children }: { page: string; stream?: boolean; children: ReactNode }) {
  const read = getAppCaseCorpus().catch(softFail(`${page}.getAppCaseCorpus`, null));
  // `stream` hands the read over unfinished, so the page's scripts are named in the server's first pass instead of once
  // the figures are in.
  const corpus = stream ? read : await read;
  return <CaseCorpusProvider corpus={corpus}>{children}</CaseCorpusProvider>;
}
