import { OWN_FILING_RFE_OPEN } from "@convex/lib/ownFilingRfe";

/**
 * What the assistant says when it finds no request for evidence. A request on a filing of the person's own (perm/rfeForms.ts
 * isOwnFilingRequest) is kept out of everything it reads, so finding none is never a "no". The words are the same for
 * every account and name no kind of case: which case holds such a filing is kept from it too. Null while the switch is off,
 * when no such request can be saved.
 */
export function unseenRequestLine(): string | null {
  return OWN_FILING_RFE_OPEN
    ? "A request for evidence can be saved where you can't read it, and nothing here says when one is. So finding none is never a \"no\": say you can't see one from here, and that the case's own page shows any that's saved, with its last day to answer."
    : null;
}
