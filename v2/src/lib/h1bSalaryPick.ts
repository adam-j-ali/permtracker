/**
 * The salary lookup's address (/lca-wages): the employer, job, state and year picked, so an answer can be shared. The
 * page, its explorer and the site's search all write it here.
 */
export const SALARY_PATH = "/lca-wages";

/** The part of the lookup an answer is drawn in: a pick scrolls to it. */
export const SALARY_ANSWER_ID = "h1b-answer";

export function salaryHref({ employer, soc, state }: { employer?: string | null; soc?: string | null; state?: string | null }): string {
  const params = new URLSearchParams();
  if (employer) params.set("employer", employer);
  if (soc) params.set("soc", soc);
  if (state) params.set("state", state);
  const qs = params.toString();
  return qs ? `${SALARY_PATH}?${qs}` : SALARY_PATH;
}
