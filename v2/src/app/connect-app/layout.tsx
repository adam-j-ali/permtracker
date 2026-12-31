import { IntentLink } from "@/components/ui/intent-link";
import { ConvexAuthNextjsServerProvider } from "@convex-dev/auth/nextjs/server";

import { ConvexProviders } from "@/app/providers";
import { SentryClientInit } from "@/components/layout/SentryClientInit";

/** A page of its own, with no menus: the one question an app asks, and the site's name. */
export default function ConnectLayout({ children }: { children: React.ReactNode }) {
  return (
    <ConvexAuthNextjsServerProvider>
      <ConvexProviders>
        <SentryClientInit />
        <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-svh w-full max-w-lg flex-col justify-center px-4 py-8">
          <IntentLink href="/" className="mb-4 inline-flex min-h-11 items-center self-start font-heading text-xl font-bold">
            PERM Tracker
          </IntentLink>{" "}
          {children}
        </main>
      </ConvexProviders>
    </ConvexAuthNextjsServerProvider>
  );
}
