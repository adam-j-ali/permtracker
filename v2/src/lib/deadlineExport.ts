/**
 * The deadline calculator's dates, ready to leave the page: as plain text to
 * paste into another system, and as a calendar file.
 *
 * Built for firms that keep their cases somewhere else (plain Salesforce, a
 * spreadsheet), where support staff work the PERM dates out by hand and type
 * them in (Oct 19 2026). The calculator does the arithmetic; these hand it
 * over without retyping. Pure, so the exact text and file are tested.
 */

import { icsCalendar } from "@convex/lib/ics";
import { formatAsOf } from "@/lib/dolFormat";

export interface DeadlineRow {
  label: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  detail: string;
}

export interface DeadlineInputs {
  pwdDate: string;
  firstRecruitment?: string;
  lastRecruitment?: string;
}

const SOURCE = "https://permtracker.app/tools/perm-deadline-calculator";

/**
 * A plain list: the dates entered, then each deadline on its own line. Any
 * warning the page shows comes first, so a pasted copy carries the same doubt
 * the page does.
 */
export function deadlinesText(rows: DeadlineRow[], inputs: DeadlineInputs, warnings: string[], today: string): string {
  const lines: string[] = [];
  for (const w of warnings) lines.push(`Check first: ${w}`);
  if (warnings.length) lines.push("");
  lines.push("Dates entered");
  lines.push(`Prevailing wage determination: ${formatAsOf(inputs.pwdDate)}`);
  if (inputs.firstRecruitment) lines.push(`First recruitment step: ${formatAsOf(inputs.firstRecruitment)}`);
  if (inputs.lastRecruitment) lines.push(`Last recruitment step: ${formatAsOf(inputs.lastRecruitment)}`);
  lines.push("");
  lines.push("PERM deadlines");
  for (const r of rows) lines.push(`${r.label}: ${formatAsOf(r.date)}`);
  lines.push("");
  lines.push(`Worked out ${formatAsOf(today)} under 20 CFR 656 at ${SOURCE}. Not legal advice.`);
  return lines.join("\n");
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * A calendar file: one all-day event per deadline, each with a reminder a week
 * before. The same dates entered give the same event ids, so importing again
 * updates rather than duplicates in calendars that honour UID.
 */
export function deadlinesIcs(rows: DeadlineRow[], inputs: DeadlineInputs, stampUtc: string): string {
  const key = [inputs.pwdDate, inputs.firstRecruitment, inputs.lastRecruitment].filter(Boolean).join("-");
  return icsCalendar({
    prodId: "-//PERM Tracker//Deadline calculator//EN",
    name: "PERM deadlines",
    stampUtc,
    events: rows.map((r) => ({
      uid: `${key.replaceAll("-", "")}-${slug(r.label)}@permtracker.app`,
      date: r.date,
      summary: `PERM: ${r.label}`,
      description: `${r.detail}\n\nWorked out at ${SOURCE}. Not legal advice.`,
      alarm: { days: 7, text: `In a week: ${r.label}` },
    })),
  });
}

export { icsStamp } from "@convex/lib/ics";
