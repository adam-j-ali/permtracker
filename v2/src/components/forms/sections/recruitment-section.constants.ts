/**
 * RecruitmentSection Constants
 *
 * US States and recruitment method options for PERM forms.
 */
import { US_STATE_NAMES } from "@/lib/usStateNames";

// ============================================================================
// US STATES
// ============================================================================

/** Every state, DC and the territories DOL files hold, by name. */
export const US_STATES = Object.entries(US_STATE_NAMES)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label));

// ============================================================================
// RECRUITMENT METHODS
// ============================================================================

/**
 * Additional recruitment methods per 20 CFR § 656.17(e)
 * Professional occupations require 3 from this list
 */
export const RECRUITMENT_METHODS = [
  { value: 'local_newspaper', label: 'Local/Ethnic Newspaper Ad' },
  { value: 'radio_ad', label: 'Radio Advertisement' },
  { value: 'tv_ad', label: 'Television Advertisement' },
  { value: 'job_fair', label: 'Job Fair' },
  { value: 'campus_placement', label: 'Campus Placement Office' },
  { value: 'trade_organization', label: 'Trade/Professional Organization' },
  { value: 'private_employment_firm', label: 'Private Employment Firm' },
  { value: 'employee_referral', label: 'Employee Referral Program' },
  { value: 'employer_website', label: "Employer's Website" },
  { value: 'job_website_ad', label: 'Job Website (Indeed, Monster, etc.)' },
  { value: 'on_campus_recruitment', label: 'On-Campus Recruitment' },
];

/** Said under the method picker once the newspaper option is chosen. */
export const ETHNIC_NEWSPAPER_HINT =
  "\"Ethnic\" is the regulation's own word (20 CFR 656.17(e)(1)(ii)(I)). DOL doesn't define the word. The usual reading is a newspaper written for one community, often in that community's language.";
