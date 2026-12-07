"use client";

import { useEffect } from "react";

import { stashClientLinkKey } from "@/lib/clientLinkKeyCarry";

/**
 * On the sign-in, sign-up and reset pages: an invitation key that rode along after the `#` moves to this tab and out
 * of the address, so the page's links (sign-up's next=, Google's return) never carry it to a server.
 */
export function ClientLinkKeyKeeper() {
  useEffect(() => {
    stashClientLinkKey();
  }, []);
  return null;
}
