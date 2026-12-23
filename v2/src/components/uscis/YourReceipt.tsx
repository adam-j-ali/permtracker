"use client";

import { useEffect, useSyncExternalStore } from "react";

import { rememberedReceipt, rememberReceipt } from "@/lib/yourReceipt";

/** Records the number a lookup is showing, after mount. Draws nothing. */
export function RememberReceipt({ receipt }: { receipt: string }) {
  useEffect(() => rememberReceipt(receipt), [receipt]);
  return null;
}

const never = () => () => {};

/**
 * A listed receipt number, with a lime "Yours" label beside it when it's the one the reader just looked up. The server draws the number
 * alone; the mark is read after mount. `marked` is the server's own mark (an address that already names the number).
 */
export function ListedReceipt({ receipt, marked = false }: { receipt: string; marked?: boolean }) {
  const remembered = useSyncExternalStore(never, rememberedReceipt, () => null);
  const own = marked || remembered === receipt;
  return own ? (
    <span data-private="" data-yours="">
      {receipt}
      {" "}
      <span className="ml-2 inline-block bg-primary px-2 font-sans text-sm font-bold text-black">Yours</span>
    </span>
  ) : (
    <>{receipt}</>
  );
}
