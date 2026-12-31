/**
 * The PERM filing dates from a wage determination and recruitment dates, for every surface that answers them: the
 * calculator at /tools/perm-deadline-calculator, the API and the assistants (calculateDates, src/lib/api/dateCalculations.ts).
 * The rules are convex/lib/perm's; this lays them out. Plain module: it stores nothing.
 */
import {
  calculateFilingWindow,
  calculatePWDExpiration,
  calculateStepDeadlineUnderPwd,
  NOTICE_MIN_BUSINESS_DAYS,
  pwdBearing,
  pwdFilingLimit,
  pwdStepLimit,
  STEP_DEADLINE_CONFIGS,
  stepDeadlineConfigFor,
  adWords,
  subtractBusinessDays,
} from "@/lib/perm";
import { inShutdownWindow } from "@/lib/permShutdown2025";
import { formatAsOf } from "@/lib/dolFormat";

export interface PermDeadlineRow {
  label: string;
  /** A few words for the dated line. */
  short: string;
  date: string;
  detail: string;
}

export interface PermDeadlines {
  rows: PermDeadlineRow[];
  warnings: string[];
  /**
   * The 180-day recruitment expiry, when it lands in the Oct-2025 window.
   * Null the rest of the time, which is almost always.
   */
  shutdownRecruitmentEnd: string | null;
  diagram: {
    pwdExpiration: string;
    windowOpens?: string;
    windowCloses?: string;
    isPwdLimited?: boolean;
  } | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Null until the wage determination's day is a whole date. */
export function permDeadlines({
  pwdDate,
  firstRecruitment,
  lastRecruitment,
  noSundayPaper = false,
}: {
  pwdDate: string;
  firstRecruitment: string;
  lastRecruitment: string;
  /** A rural area with no Sunday newspaper: the ads may then run on any day (convex/lib/perm/recruitment/adChoices.ts). */
  noSundayPaper?: boolean;
}): PermDeadlines | null {
  if (!DATE_RE.test(pwdDate)) return null;
  try {
    const warnings: string[] = [];
    // Not a warning. DOL said it would ACCEPT a filing on this date, so the
    // warning band would read as "you have a problem" when the fact is the
    // opposite. It gets its own band, still above the dates, because a
    // reader who sees "your window closed" and stops reading has been told
    // the wrong thing.
    //
    // ONLY THE RECRUITMENT EXPIRY CAN EVER LAND IN DOL'S WINDOW, and it is
    // worth writing down why the other half of DOL's sentence is not
    // implemented here. The announcement covers a recruitment effort OR a
    // prevailing wage determination that expired between 1 October and 2
    // November 2025. But `calculatePWDExpiration` implements the OEWS
    // wage-year rule, under which a determination expires either on a June
    // 30 or on a date 90 days after issue in the 2 April to 30 June window.
    // That is June 30, or 1 July through 28 September. October is not
    // reachable. A branch testing the PWD expiration against this window
    // would be dead code, and `permShutdown2025.test.ts` sweeps the whole
    // determination-date domain to keep that true: if the wage-year rule
    // ever changes, that test fails and this comment is the instruction to
    // put the branch back.
    let shutdownRecruitmentEnd: string | null = null;
    let diagram: {
      pwdExpiration: string;
      windowOpens?: string;
      windowCloses?: string;
      isPwdLimited?: boolean;
    } | null = null;
    const pwdExpiration = calculatePWDExpiration(pwdDate);
    const rows: PermDeadlineRow[] = [
      {
        label: "Prevailing wage determination expires",
        short: "Wage expires",
        date: pwdExpiration,
        detail:
          "20 CFR 656.40(c). Recruitment has to begin by this date, or the application be filed by it. Once recruitment begins inside it, this date no longer limits the filing.",
      },
    ];

    if (DATE_RE.test(firstRecruitment)) {
      // The wage determination limits the steps and the filing only while
      // the central rule says so (convex/lib/perm/dates/pwdValidity.ts):
      // recruitment begun inside its validity leaves the 180-day rule alone.
      const pwd = { pwdDeterminationDate: pwdDate, pwdExpirationDate: pwdExpiration, firstPwdStep: firstRecruitment };
      const bearing = pwdBearing(pwd);
      const stepLimit = pwdStepLimit(pwd);
      const step = (i: 0 | 1 | 2) =>
        calculateStepDeadlineUnderPwd(firstRecruitment, stepLimit, stepDeadlineConfigFor(STEP_DEADLINE_CONFIGS[i], { noSundayPaper })).date ?? "";
      // The step's deadline is the last day the notice may END. Posting takes ten business days, so it has
      // to go up ten business days before that: the date the app's own deadline list shows.
      const noticeEnd = step(1);
      const deadlines = {
        notice_of_filing_deadline: noticeEnd ? subtractBusinessDays(noticeEnd, NOTICE_MIN_BUSINESS_DAYS) : "",
        job_order_start_deadline: step(0),
        first_sunday_ad_deadline: step(2),
      };
      if (bearing === "began-inside") {
        rows[0]!.detail =
          "20 CFR 656.40(c). Recruitment began inside this date, so it no longer limits the filing: the 180-day rule closes the window.";
      }

      // The date recruitment itself stops supporting a filing, uncapped by
      // the wage determination. That is a DIFFERENT quantity from the filing
      // window's close, which this tool shows and which is the earlier of
      // this and the PWD expiration.
      //
      // Asked of the same composite with no `pwdExpirationDate`, so it is
      // still the canonical function answering. Reaching for the raw
      // `calculateETA9089Window` is the mistake this file already carries a
      // warning about, and re-deriving first + 180 here would put a second
      // copy of the regulation in a component.
      const recruitmentOnly = calculateFilingWindow({
        firstRecruitmentDate: firstRecruitment,
        lastRecruitmentDate: firstRecruitment,
      });
      if (recruitmentOnly && inShutdownWindow(recruitmentOnly.closes)) {
        shutdownRecruitmentEnd = recruitmentOnly.closes;
      }

      rows.push(
        {
          label: "Notice of filing must be posted by",
          short: "Post the notice by",
          date: deadlines.notice_of_filing_deadline,
          detail: "It stays up for ten consecutive business days. Posted by this date, it finishes inside the recruitment window.",
        },
        {
          label: "State job order must start by",
          short: "Start the job order by",
          date: deadlines.job_order_start_deadline,
          detail: "Thirty days minimum, run through the state workforce agency.",
        },
        {
          label: adWords("First Sunday advertisement by", { noSundayPaper }),
          short: "First ad by",
          date: deadlines.first_sunday_ad_deadline,
          detail: noSundayPaper
            ? "Two print advertisements are required, in the edition with the widest circulation in the area."
            : "Two Sunday print advertisements are required, in a paper of general circulation.",
        },
      );

      // 20 CFR 656.40(c): recruitment has to begin during the
      // determination's validity. A first step after the expiration is not a
      // timeline, it is a problem, and the dates below it would be fiction.
      if (bearing === "began-after") {
        warnings.push(
          `The first recruitment step is after the prevailing wage determination expires (${formatAsOf(pwdExpiration)}). Recruitment has to begin during the determination's validity, so these dates can't support a filing as entered.`,
        );
      }

      const hasLast = DATE_RE.test(lastRecruitment);
      if (hasLast && lastRecruitment < firstRecruitment) {
        // Reversed order would still produce plausible-looking dates:
        // opens = last + 30 and closes = first + 180 usually keep
        // opens < closes, so nothing downstream would look wrong. Warn and
        // withhold the window instead of printing arithmetic on nonsense.
        warnings.push(
          "The last recruitment step is before the first one. Check the order of the two dates, because the filing window isn’t shown until they make sense.",
        );
      } else {
        // The app's canonical model, not the raw calculator: the window
        // CLOSES at first + 180, or at the PWD expiration while the PWD
        // still limits the case (recruitment begun before the determination,
        // pwdFilingLimit). calculateFilingWindow carries the cap and says
        // when it applied, which is exactly the insight worth surfacing.
        const window = calculateFilingWindow({
          firstRecruitmentDate: firstRecruitment,
          // With no last step yet, the close is still knowable (it hangs on
          // the FIRST step); the open is not, so it is simply not shown.
          lastRecruitmentDate: hasLast ? lastRecruitment : firstRecruitment,
          pwdExpirationDate: pwdFilingLimit(pwd),
        });
        if (window) {
          diagram = {
            pwdExpiration,
            windowOpens: hasLast ? window.opens : undefined,
            windowCloses: window.closes,
            isPwdLimited: window.isPwdLimited,
          };
          if (hasLast) {
            rows.push({
              label: "Ready to file the ETA-9089",
              short: "File from",
              date: window.opens,
              detail:
                "The filing window opens 30 days after the last required recruitment step, the quiet period. Filing before this is an automatic denial.",
            });
          }
          rows.push({
            label: "ETA-9089 filing window closes",
            short: "Window closes",
            date: window.closes,
            detail: window.isPwdLimited
              ? "Capped by the prevailing wage expiration. Recruitment began before the determination was issued, so the application has to be filed while it's still valid (20 CFR 656.40(c))."
              : "One hundred and eighty days after the first recruitment step. Recruitment older than this can’t support a filing.",
          });
          if (window.opens > window.closes) {
            warnings.push(
              "The window opens after it closes: the 30-day quiet period after the last step runs past the filing deadline. As entered, there’s no day on which this case could be filed.",
            );
          }
        }
      }
    }

    return {
      // In date order, whichever date was entered first: the page, the copied text and the calendar file all list these.
      rows: rows.sort((x, y) => x.date.localeCompare(y.date)),
      warnings,
      shutdownRecruitmentEnd,
      diagram: diagram ?? { pwdExpiration },
    };
  } catch {
    // A malformed date reaches here rather than crashing the page. The inputs
    // are date pickers, so this is the paste-a-bad-value path.
    return null;
  }
}
