/**
 * The day USCIS received a case, as a filter and a sort over the receipts (Dec 22 2026). Only a receipt whose own page
 * said "Case Was Received" has one (about one in eight of the sample), so it's a column beside the received month, never
 * in its place. Off until the server's table holds the column and its index
 * (`scripts/build_case_index.py --receipt-days`): a search naming a column that isn't there fails whole.
 */
export const RECEIVED_DAYS_ON: boolean = false;
