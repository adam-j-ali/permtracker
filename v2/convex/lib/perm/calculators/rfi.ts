import { addDays, parseISO, format } from 'date-fns';
import { RFI_DUE_DAYS } from '../constants';

/**
 * The due day filled in for an RFI (Request for Information): 30 calendar days from the received date.
 *
 * 20 CFR 656.20(d) names no number of days; DOL's letter prints the day, 30 days in practice. So this is where the box
 * starts, and the day typed from the letter replaces it (V-RFI-02).
 *
 * @param receivedDate - Date RFI was received (YYYY-MM-DD)
 * @returns RFI due date (YYYY-MM-DD)
 *
 * @example
 * calculateRFIDueDate('2024-10-15') // '2024-11-14'
 * calculateRFIDueDate('2024-12-15') // '2025-01-14'
 */
export function calculateRFIDueDate(receivedDate: string): string {
  const received = parseISO(receivedDate);
  const dueDate = addDays(received, RFI_DUE_DAYS);
  return format(dueDate, 'yyyy-MM-dd');
}

/**
 * An RFI's due day once its received day changes: the day typed from the letter stays while it's still after the
 * received day, and a day that was only filled in is filled in again.
 */
export function rfiDueAfterReceivedChange(
  received: string,
  before: { received?: string | null; due?: string | null },
): string {
  const filledIn = !before.due || (!!before.received && before.due === calculateRFIDueDate(before.received));
  return !filledIn && before.due! > received ? before.due! : calculateRFIDueDate(received);
}
