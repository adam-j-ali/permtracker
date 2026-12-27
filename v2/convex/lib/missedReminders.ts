/**
 * A reminder is due on one day, so a day the reminder run failed is a reminder nobody got. The run by hand after such a
 * stretch takes the first day of it (`since`) and sends each missed reminder once, with the days left now.
 */
export interface ReminderHistory {
  /** Days from today to the deadline. */
  daysUntil: number;
  /** The days before a deadline this person is reminded on. */
  reminderDays: readonly number[];
  /** How many days ago the stretch without reminders began. */
  daysSince: number;
  /** For this deadline, how many days were left at each reminder already sent. */
  told: readonly number[];
}

/** Whether a reminder day fell in the stretch, before today, and nothing has been sent for it or after it. */
export function reminderMissed({ daysUntil, reminderDays, daysSince, told }: ReminderHistory): boolean {
  const missed = reminderDays.filter((before) => before > daysUntil && before - daysUntil <= daysSince);
  return daysUntil > 0 && missed.length > 0 && !told.some((left) => left <= Math.min(...missed));
}
