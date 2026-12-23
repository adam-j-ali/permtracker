/**
 * /records in the Telegram bot: one month of ICE detention, border encounters or layoff notices, or one fiscal year of
 * the immigration courts, with the figures the site's pages and its search give for it (convex/lib/telegramRecords.ts
 * reads the words). A month the source doesn't hold is said with the months it does.
 *
 * Plain module: the unit project tests it.
 */
import { formatInt, formatShare } from "@convex/lib/format";
import { longDate, monthYear } from "@convex/lib/months";
import type { LookupFound } from "@convex/lib/telegramLookup";
import type { RecordsAsk } from "@convex/lib/telegramRecords";
import { BORDER_ENCOUNTERS_PATH, cbpYearEarlier, regionName, type CbpEncountersDoc } from "@/lib/cbpEncounters";
import { COURTS_PATH, type EoirDoc } from "@/lib/eoirCourts";
import { ICE_DETENTION_PATH, newestWholeMonth, yearEarlier, type IceDetentionDoc } from "@/lib/iceDetention";
import { WARN_STATE_COUNT } from "@/lib/warnStates";
import { stateName } from "@/lib/usStateNames";

const name = (month: string) => monthYear(month) ?? month;
const plural = (n: number, one: string, many: string) => `${formatInt(n)} ${n === 1 ? one : many}`;
/** ", 12% more than a year earlier", or nothing with no such month to compare. */
const against = (now: number, before: number | undefined): string => {
  if (!before) return "";
  const change = (now - before) / before;
  return `, ${formatShare(Math.abs(change))} ${change >= 0 ? "more" : "fewer"} than a year earlier`;
};
const notHeld = (title: string, asked: string, whose: string, months: readonly { month: string }[], path: string): LookupFound => ({
  found: true,
  title,
  lines: [`${whose} figures here run from ${name(months[0]!.month)} to ${name(months[months.length - 1]!.month)}, so ${name(asked)} isn't in them.`],
  link: { label: title, path },
});

export function detentionAnswer(asked: string | null, doc: IceDetentionDoc): LookupFound {
  const title = "ICE detention";
  const m = asked ? doc.months.find((x) => x.month === asked) : (newestWholeMonth(doc) ?? doc.months[doc.months.length - 1]);
  if (!m) return notHeld(title, asked!, "ICE's", doc.months, ICE_DETENTION_PATH);
  const before = m.partial ? undefined : yearEarlier(doc, m.month)?.adp;
  const parts = [m.adpConvicted, m.adpPending, m.adpOther];
  const total = parts.reduce<number>((a, b) => a + (b ?? 0), 0);
  const pulled = doc.pulled ? longDate(doc.pulled) : null;
  return {
    found: true,
    title,
    lines: [
      `ICE held ${formatInt(m.adp)} people on an average day in ${name(m.month)}${against(m.adp, before)}.`,
      ...(m.partial ? ["That counts only the month's days before ICE pulled its figures."] : []),
      ...(total > 0 && parts.every((p) => p !== undefined)
        ? [`${formatShare(m.adpConvicted! / total)} had a criminal conviction, ${formatShare(m.adpPending! / total)} had charges pending and ${formatShare(m.adpOther! / total)} had neither.`]
        : []),
      ...(m.alos ? [`Stays that ended that month lasted ${plural(Math.round(m.alos), "day", "days")} on average.`] : []),
      `From ICE's detention statistics${pulled ? `, pulled on ${pulled}` : ""}.`,
    ],
    link: { label: title, path: ICE_DETENTION_PATH },
  };
}

export function borderAnswer(asked: string | null, doc: CbpEncountersDoc): LookupFound {
  const title = "Border encounters";
  const m = asked ? doc.months.find((x) => x.month === asked) : doc.months[doc.months.length - 1];
  if (!m) return notHeld(title, asked!, "CBP's", doc.months, BORDER_ENCOUNTERS_PATH);
  const regions = Object.entries(m.regions).sort((a, b) => b[1] - a[1]);
  return {
    found: true,
    title,
    lines: [
      `CBP recorded ${plural(m.total, "encounter", "encounters")} in ${name(m.month)}${against(m.total, cbpYearEarlier(doc, m.month)?.total)}.`,
      ...regions.map(([r, n]) => `${regionName(r)}: ${formatInt(n)}`),
      "An encounter is one event, so a person met twice counts twice. The figures are CBP's own.",
    ],
    link: { label: title, path: BORDER_ENCOUNTERS_PATH },
  };
}

/** One month's layoff notices, a row for each state that published any. */
export interface WarnMonth {
  month: string;
  states: readonly { state: string; notices: number; sponsors: number; workers: number; counted: number }[];
}

export function layoffsAnswer(got: WarnMonth, today: string): LookupFound {
  const sum = (k: "notices" | "sponsors" | "workers" | "counted") => got.states.reduce((a, s) => a + s[k], 0);
  const [notices, sponsors, workers, counted] = [sum("notices"), sum("sponsors"), sum("workers"), sum("counted")];
  const link = { label: "Layoff notices", path: "/layoffs" };
  const soFar = got.month === today.slice(0, 7) ? " so far" : "";
  if (notices === 0) return { found: true, title: link.label, lines: [`The states' lists we read hold no layoff notices dated ${name(got.month)}${soFar}.`], link };
  const top = [...got.states].sort((a, b) => b.notices - a.notices).slice(0, 3);
  return {
    found: true,
    title: link.label,
    lines: [
      `States published ${plural(notices, "layoff notice", "layoff notices")} dated ${name(got.month)}${soFar}.`,
      ...(workers > 0
        ? [`${counted === notices ? "They name" : `The ${formatInt(counted)} that give a number name`} ${plural(workers, "worker", "workers")}.`]
        : []),
      ...(sponsors > 0 ? [`${formatInt(sponsors)} ${sponsors === 1 ? "is" : "are"} from ${sponsors === 1 ? "a company" : "companies"} that sponsored green cards.`] : []),
      `The most: ${top.map((s) => `${stateName(s.state)} ${formatInt(s.notices)}`).join(", ")}.`,
      `From the WARN Act notices ${WARN_STATE_COUNT - 1} states and DC publish, some of them weeks late.`,
    ],
    link,
  };
}

export function courtsAnswer(asked: string | null, doc: EoirDoc): LookupFound {
  const title = "Immigration courts";
  const n = doc.national;
  const link = { label: title, path: COURTS_PATH };
  const fy = asked ?? String(doc.fy);
  const [received, decided] = [n.received_by_fy[fy], n.completed_by_fy[fy]];
  const asOf = longDate(doc.as_of) ?? doc.as_of;
  if (received === undefined && decided === undefined) {
    const years = Object.keys(n.completed_by_fy).sort();
    return { found: true, title, lines: [`The court figures here run from FY${years[0]} to FY${years[years.length - 1]}, so FY${fy} isn't in them.`], link };
  }
  // The median and the asylum decisions are the newest full year's.
  const newest = fy === String(doc.fy);
  return {
    found: true,
    title,
    lines: [
      ...(decided !== undefined ? [`Immigration judges decided ${plural(decided, "case", "cases")} in FY${fy}${Number(fy) > doc.fy ? " so far" : ""}.`] : []),
      ...(received !== undefined ? [`The courts received ${plural(received, "case", "cases")} that year.`] : []),
      ...(newest && n.median_days !== null ? [`Half were decided within ${plural(n.median_days, "day", "days")}.`] : []),
      ...(newest && n.asylum && n.asylum.decided > 0
        ? [`Asylum was granted in ${formatShare(n.asylum.granted / n.asylum.decided)} of ${formatInt(n.asylum.decided)} asylum decisions.`]
        : []),
      `${plural(n.pending, "case was", "cases were")} waiting on ${asOf}.`,
      "From the Justice Department's immigration court case file. For one court, send /court and its city.",
    ],
    link,
  };
}

/** The answer to one ask, from the readings its list needs; a list with no figures loaded is a failed read. */
export async function recordsAnswer(
  ask: RecordsAsk,
  today: string,
  read: {
    detention: () => Promise<IceDetentionDoc | null>;
    border: () => Promise<CbpEncountersDoc | null>;
    layoffs: (month: string | null) => Promise<WarnMonth | null>;
    courts: () => Promise<EoirDoc | null>;
  },
): Promise<LookupFound> {
  const loaded = <T,>(x: T | null): T => {
    if (x === null) throw new Error(`no ${ask.list} figures could be read`);
    return x;
  };
  switch (ask.list) {
    case "detention":
      return detentionAnswer(ask.month, loaded(await read.detention()));
    case "border":
      return borderAnswer(ask.month, loaded(await read.border()));
    case "layoffs":
      return layoffsAnswer(loaded(await read.layoffs(ask.month)), today);
    case "courts":
      return courtsAnswer(ask.fy, loaded(await read.courts()));
  }
}
