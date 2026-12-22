/**
 * The page a right-clicked selection opens. A DOL case number, a USCIS receipt or a receipt block gets its own page;
 * anything else opens the case lookup with nothing filled in, so no other selected text ever leaves the browser.
 */
import { caseHref } from "../../src/lib/caseLinks";
import { API_ORIGIN } from "./api";
import { routeQuery } from "./route";

export function pageFor(selection: string): string {
  const routed = routeQuery(selection);
  if (routed.kind === "case") return `${API_ORIGIN}${caseHref(routed.number)}`;
  if (routed.kind === "receipt") return `${API_ORIGIN}/uscis-case-status?receipt=${encodeURIComponent(routed.receipt)}`;
  if (routed.kind === "block" && /^IOE\d{5}$/.test(routed.block)) return `${API_ORIGIN}/uscis-receipt-blocks/${routed.block}`;
  return `${API_ORIGIN}/perm-case-status`;
}
