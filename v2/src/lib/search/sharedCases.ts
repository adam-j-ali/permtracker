import { caseSearchNumbers, filterBySearch } from "@convex/lib/caseListHelpers";

type SharedCase = Parameters<typeof caseSearchNumbers>[0] & { employerName: string; positionTitle: string };

/**
 * The cases a firm shares with an account that match what's typed in the app's search box, best first: by the matcher of
 * the account's own case list, over the employer, the job, who shares it and the numbers its shared page shows.
 */
export function sharedMatching<T extends { sharedBy: string; case: SharedCase }>(shared: readonly T[], query: string): T[] {
  const rows = shared.map((s) => ({
    s,
    employerName: s.case.employerName,
    positionTitle: s.case.positionTitle,
    notes: s.sharedBy,
    searchNumbers: caseSearchNumbers(s.case),
  }));
  return filterBySearch(rows, query).map((r) => r.s);
}
