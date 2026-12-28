/**
 * PERM date utilities.
 *
 * Business day calculations, federal holidays, and filing window logic.
 */

// Core date utilities
export {
  addDaysUTC,
  validateISODate,
  formatUTC,
  lastSundayOnOrBefore,
  isValidISODate,
} from './dateUtils';

// Business day utilities
export { addBusinessDays, subtractBusinessDays, countBusinessDays, onOrNextBusinessDay } from './businessDays';

// Federal holiday utilities
export {
  getFederalHolidays,
  isFederalHoliday,
  federalHolidayName,
  isBusinessDay,
  type FederalHoliday,
} from './holidays';

// The days federal offices are shut, ordered closings with the holidays
export { dolClosedName, dolClosedWords, federalOfficesOpen, isLcaWorkday } from './closings';

// Filing window calculations
export {
  // Constants
  FILING_WINDOW_WAIT_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
  RECRUITMENT_WINDOW_DAYS,
  PWD_RECRUITMENT_BUFFER_DAYS,
  // Types
  type FilingWindow,
  type FilingWindowStatus,
  type FilingWindowInput,
  type RecruitmentWindow,
  // Types
  type MethodDateFields,
  // Functions
  getMethodLatestDate,
  calculateFilingWindow,
  getFilingWindowStatus,
  formatFilingWindow,
  calculateRecruitmentWindowCloses,
  calculateRecruitmentWindowFromCase,
  calculateRecruitmentExpiration,
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  lastStepToBegin,
  getRecruitmentOverDate,
  getReadyToFileDate,
  calculateFilingWindowFromCase,
  getFilingWindowStatusFromCase,
} from './filingWindow';
export {
  type PwdBearing,
  type PwdBearingInput,
  getFirstRecruitmentStepForPwd,
  methodFirstDay,
  pwdBearing,
  pwdBearingFromCase,
  pwdFilingLimit,
  pwdFilingLimitFromCase,
  type PwdStepLimit,
  pwdStepLimit,
  pwdStepLimitFromCase,
} from './pwdValidity';
