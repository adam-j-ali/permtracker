/**
 * Whether the API answers one USCIS receipt number (`POST /v1/uscis/receipt-status`), and so whether the OpenAPI
 * document, the assistant tools, the developer page and the plan's limits name it. Only the exact word "on" opens it;
 * unset, the address answers like any that isn't an endpoint. It stays off until the Privacy Policy and the API terms
 * describe it. The documents are built with the site, so turning it on needs a build as well as a restart.
 *
 * It also follows the site's own switch for showing a receipt's last status.
 *
 * Pure: no server-only import (the registry reads it).
 */
import { RECEIPT_LAST_STATUS_SHOWN } from "@/lib/uscisSample";

export function receiptLookupOpen(): boolean {
  return RECEIPT_LAST_STATUS_SHOWN && process.env.RECEIPT_LOOKUP_API_OPEN === "on";
}
