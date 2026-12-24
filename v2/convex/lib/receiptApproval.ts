/** A receipt status that says USCIS approved the case ("Case Was Approved", "Case Approved", "... Approved And ..."). */
export function isReceiptApproval(status: string | undefined): boolean {
  return /\bapproved\b/i.test(status ?? "") && !/\b(reinstated|reversed|affirmed)\b/i.test(status ?? "");
}
