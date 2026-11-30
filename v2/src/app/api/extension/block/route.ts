import { readReceiptBlock } from "@/lib/api/figureReads";
import { keylessGet, keylessOptions } from "@/lib/api/keyless";

export const dynamic = "force-dynamic";

/**
 * GET /api/extension/block?block=IOE09366: one receipt block's figures (each form's shares with their margins), as its
 * page shows them. The block's own page carries no lookup limit, and neither does this: it names no receipt and no
 * status of any one case. No key, under the extension's shared limits.
 */
export const GET = keylessGet(
  "extension",
  (url) => {
    const block = (url.searchParams.get("block") ?? "").slice(0, 12).trim().toUpperCase();
    return /^IOE\d{5}$/.test(block)
      ? { ok: true, value: block }
      : { ok: false, message: "Send a block as ?block=, IOE and five digits, like IOE09366." };
  },
  (block) => readReceiptBlock(block),
);

export const OPTIONS = keylessOptions;
