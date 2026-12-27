"use client";

import { useCallback, useEffect, useState } from "react";

import { addressHash, browserAlertPlace } from "@/lib/browserAlerts";
import { pushAddressHere } from "@/lib/pushSubscription";

export interface ThisBrowser {
  /** Whether it can be notified, or an iPhone that needs the site on its home screen first. */
  place: ReturnType<typeof browserAlertPlace>;
  /** Its own push address, and the hash our server knows it by; null while it has none. */
  address: { endpoint: string; hash: string } | null;
  /** Read the address again, once a first notification has given it one. */
  refresh: () => Promise<void>;
}

/** The browser this page is open in, as the notifications without an account know it. */
export function useThisBrowser(): ThisBrowser {
  const [place, setPlace] = useState<ThisBrowser["place"]>(null);
  const [address, setAddress] = useState<ThisBrowser["address"]>(null);
  const refresh = useCallback(async () => {
    const endpoint = await pushAddressHere();
    setAddress(endpoint ? { endpoint, hash: await addressHash(endpoint) } : null);
  }, []);
  useEffect(() => {
    setPlace(browserAlertPlace());
    void refresh();
  }, [refresh]);
  return { place, address, refresh };
}
