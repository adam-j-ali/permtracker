/**
 * The days an unusual share of open USCIS cases carry as their last update. The day alone says nothing about one case,
 * so wherever a person sees it as theirs, this line goes beside it. From random draws of open cases in our receipt
 * sample, read December 27, 2026 (1,133 to 1,490 a form; I-140, I-751 and I-765 showed no such day). The guide
 * "What silent updates mean" (content/guides/uscis-silent-updates.mdx) draws the same shares.
 */
const CROWDED_DAYS = [
  { form: "I-485", from: "2026-07-11", to: "2026-07-13", said: "July 11 to 13, 2026", share: "About 1 in 3" },
  { form: "I-130", from: "2022-02-17", to: "2022-02-21", said: "February 17 to 21, 2022", share: "About 1 in 5" },
  { form: "N-400", from: "2026-05-10", to: "2026-05-11", said: "May 10 or 11, 2026", share: "About 1 in 10" },
  { form: "N-400", from: "2026-07-16", to: "2026-07-17", said: "July 16 or 17, 2026", share: "About 1 in 12" },
] as const;

/** What to know about an update dated `day` on this form, or null when few other open cases share the day. */
export function crowdedDayLine(form: string | null | undefined, day: string | null | undefined): string | null {
  const hit = day ? CROWDED_DAYS.find((d) => d.form === form && d.from <= day && day <= d.to) : undefined;
  return hit ? `${hit.share} open ${hit.form} cases show an update from ${hit.said}, so this one likely says nothing about yours alone.` : null;
}
