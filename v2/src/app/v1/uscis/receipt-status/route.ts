import { apiPost, unknownEndpoint } from "@/lib/api/route";
import { receiptLookupOpen } from "@/lib/api/receiptLookupOpen";
import { lookUpReceipt } from "@/lib/api/receiptStatus";

export const dynamic = "force-dynamic";

const post = apiPost("/uscis/receipt-status", ["receipt"], 'Send JSON with one number and nothing else, like {"receipt": "EAC3512345678"}.', (caller, body) => lookUpReceipt(caller, body.receipt));

/** One USCIS receipt number's last status, the number in the body. Behind RECEIPT_LOOKUP_API_OPEN. */
export async function POST(request: Request): Promise<Response> {
  return receiptLookupOpen() ? post(request) : unknownEndpoint();
}
