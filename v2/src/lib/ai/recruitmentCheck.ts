/**
 * Whether a set of recruitment dates works, for the assistant: "does Sunday, March 14 work for our second ad?"
 *
 * A model can't be trusted to know the weekday of a date, and it was handed no way to look one up: the rules ran only
 * when a card was made to save the date. So a question about a date still being planned was answered from memory. Every
 * answer here is the app's own rule: the validator a save goes through, the central deadline list, and the filing window.
 */
import {
  buildDeadlineInput,
  calculateFilingWindowFromCase,
  calculatePWDExpiration,
  cantFileLine,
  extractActiveDeadlines,
  federalHolidayName,
  getReadyToFileDate,
  mapToValidatorFormat,
  pwdBearingFromCase,
  validateRecruitment,
  adWords,
} from '@convex/lib/perm';
import { andWords } from '@convex/lib/format';
import { weekdayName } from '@convex/lib/months';
import type { RecruitmentDates } from './tools';

const DAYS = {
  pwdDeterminationDate: 'Wage determination',
  pwdExpirationDate: 'Wage determination expires',
  jobOrderStartDate: 'Job order starts',
  jobOrderEndDate: 'Job order ends',
  sundayAdFirstDate: 'First Sunday ad',
  sundayAdSecondDate: 'Second Sunday ad',
  noticeOfFilingStartDate: 'Notice of filing starts',
  noticeOfFilingEndDate: 'Notice of filing ends',
} as const satisfies Partial<Record<keyof RecruitmentDates, string>>;

/** The steps every PERM needs, each by the days that say it's done. */
const REQUIRED: readonly (readonly [string, readonly (keyof RecruitmentDates)[]])[] = [
  ['the job order', ['jobOrderStartDate', 'jobOrderEndDate']],
  ['both Sunday ads', ['sundayAdFirstDate', 'sundayAdSecondDate']],
  ['the notice of filing', ['noticeOfFilingStartDate', 'noticeOfFilingEndDate']],
];

/** What of a saved case the check reads: the recruitment's own dates and choices, nothing else on it. */
const FROM_CASE = [...Object.keys(DAYS), 'additionalRecruitmentMethods', 'isProfessionalOccupation', 'sundayAdSecondInJournal', 'noSundayPaper'] as const;

const WAGE_WORDS = {
  none: null,
  'not-begun': 'The first job order, Sunday ad or additional step has to start on or before this day',
  'began-inside': 'Recruitment began while it was valid, so it no longer limits the filing',
  'began-before': 'Recruitment began before the determination, so the ETA 9089 has to be filed on or before this day',
  'began-after': 'Recruitment began after it expired, so this wage determination no longer covers it',
  'determination-unknown': 'Give the determination date to know whether it still limits the filing',
} as const;

/** The per-step days worth handing back; nothing else a case might owe belongs in an answer about its ads. */
const STEP_TYPES: ReadonlySet<string> = new Set([
  'job_order_start_deadline',
  'first_sunday_ad_deadline',
  'second_sunday_ad_deadline',
  'notice_of_filing_start_deadline',
  'recruitment_window_closes',
]);

const realDay = (iso: string) => {
  const at = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === iso;
};

export function checkRecruitment(sent: RecruitmentDates, saved: Record<string, unknown> | null, today: string): Record<string, unknown> {
  const given = Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== undefined));
  const kept = Object.fromEntries(FROM_CASE.filter((f) => saved?.[f] !== undefined && saved[f] !== null && saved[f] !== '').map((f) => [f, saved![f]]));
  const dates = { ...kept, ...given } as RecruitmentDates;
  // A new determination date brings its own expiry: the saved one was the old date's.
  if (dates.pwdDeterminationDate && !given.pwdExpirationDate && (given.pwdDeterminationDate || !dates.pwdExpirationDate) && realDay(dates.pwdDeterminationDate)) {
    dates.pwdExpirationDate = calculatePWDExpiration(dates.pwdDeterminationDate);
  }

  const days = (Object.keys(DAYS) as (keyof typeof DAYS)[]).flatMap((f) => (dates[f] ? [{ field: f, date: dates[f] }] : []));
  if (days.length === 0) return { error: 'No date to check.', suggestion: 'Ask which date they mean, with its year.' };
  const wrong = days.find((d) => !realDay(d.date));
  if (wrong) return { error: `${wrong.date} isn't a day on the calendar.`, suggestion: 'Ask them for the date again.' };

  const rules = validateRecruitment({
    ...mapToValidatorFormat(dates),
    is_professional_occupation: dates.isProfessionalOccupation ?? false,
    sunday_ad_second_in_journal: dates.sundayAdSecondInJournal ?? false,
    no_sunday_paper: dates.noSundayPaper ?? false,
  });
  const window = calculateFilingWindowFromCase({ ...dates, isProfessionalOccupation: dates.isProfessionalOccupation ?? false });
  const firstDay = window ? getReadyToFileDate(dates, window.opens) : undefined;
  const says = WAGE_WORDS[pwdBearingFromCase(dates)];
  const wage = says && adWords(says, dates);
  // The case page's own sentence. The rest of the saved case says whether the ETA 9089 is filed already, or needed at all.
  const cantFile = cantFileLine({ ...saved, ...dates }, today);

  // Two ad dates alone read as "you can file now".
  const undated = REQUIRED.filter(([, needs]) => needs.some((f) => !dates[f])).map(([step]) => step);

  return {
    dates: days.map(({ field, date }) => {
      const holiday = federalHolidayName(date);
      return { what: adWords(DAYS[field], dates), date, weekday: weekdayName(date), ...(holiday ? { federalHoliday: holiday } : {}), ...(field in given ? {} : { savedOnCase: true }) };
    }),
    // The same rules a save goes through; none broken is an empty list.
    problems: [...rules.errors, ...rules.warnings].map((p) => p.message),
    startBy: extractActiveDeadlines(buildDeadlineInput(dates), today)
      .filter((d) => STEP_TYPES.has(d.type))
      .map((d) => ({ what: d.label, date: d.date, weekday: weekdayName(d.date) })),
    ...(cantFile
      ? { filing: { cantFile } }
      : window && firstDay && firstDay <= window.closes
        ? { filing: { firstDay, lastDay: window.closes, countsOnly: 'the dates here; a later step moves the first day', ...(undated.length ? { cantFileYet: `No dates were given for ${andWords(undated)}. The ETA 9089 needs every required step done first: say the first day is no sooner than this one, ask for those dates, and never say it can be filed now.` } : {}) } }
        : {}),
    ...(wage && dates.pwdExpirationDate ? { wageDetermination: { expires: dates.pwdExpirationDate, means: wage } } : {}),
    rule: '20 CFR 656.17(e), 656.10(d) and 656.40(c)',
  };
}
