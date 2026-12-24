import { LATER_DECISIONS_OPEN } from "@convex/lib/laterDecisions";
import { OWN_FILING_RFE_OPEN } from "@convex/lib/ownFilingRfe";

/**
 * What the assistant says when it finds no request for evidence. A request on a filing of the person's own (perm/rfeForms.ts
 * isOwnFilingRequest) is kept out of everything it reads, so finding none is never a "no". The words are the same for
 * every account and name no kind of case: which case holds such a filing is kept from it too. A notice of intent to deny
 * on such a case is kept out the same way (laterDecisions.ts). Null while both switches are off, when neither can be saved.
 */
export function unseenRequestLine(): string | null {
  // The later decisions kept out of what it reads are said beside the requests, in the same words for every account.
  const later = LATER_DECISIONS_OPEN ? " The same goes for the day USCIS revoked an approval or denied a work permit or a travel document." : "";
  return OWN_FILING_RFE_OPEN || LATER_DECISIONS_OPEN
    ? "A request for evidence or a notice from USCIS can be saved where you can't read it, and nothing here says when one is. So finding none is never a \"no\": say you can't see one from here, and that the case's own page shows any that's saved, with its last day to answer." + later
    : null;
}
