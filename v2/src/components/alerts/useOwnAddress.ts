"use client";

import { useEffect, useState } from "react";

import { loadOwnAddress } from "@/lib/search/ownNumbers";

/**
 * The signed-in reader's own proved address, or null. Asked in the browser after the page has loaded, so public pages
 * stay static; the server's markup is always the signed-out one.
 */
export function useOwnAddress(): string | null {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadOwnAddress().then((found) => {
      if (live) setAddress(found);
    });
    return () => {
      live = false;
    };
  }, []);
  return address;
}
