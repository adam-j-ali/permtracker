/**
 * /settings/extension: where the Chrome extension signs in, and where a person signs every browser out.
 *
 * The extension opens this page in Chrome's own sign-in window with `?connect=<its id>`. The proxy sends a signed-out
 * visitor through the site's sign-in first (every way the site offers), then back here.
 */
import type { Metadata } from "next";
import { Suspense } from "react";

import { ExtensionConnectClient } from "./ExtensionConnectClient";

export const metadata: Metadata = {
  title: "Chrome extension",
  robots: { index: false, follow: false },
};

export default function ExtensionSettingsPage() {
  // The page reads ?connect= in the browser (useSearchParams), so it renders inside a boundary.
  return (
    <Suspense>
      <ExtensionConnectClient />
    </Suspense>
  );
}
