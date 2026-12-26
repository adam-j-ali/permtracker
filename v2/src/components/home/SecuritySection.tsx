import { LockKeyIcon } from "@phosphor-icons/react/ssr";

import { RecordList } from "@/components/data/RecordList";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KEEP_SIGNED_IN_OPEN } from "@/lib/auth/keepSignedIn";
import { IDLE_SIGN_OUT_MINUTES } from "@/lib/auth/session";
import { HOME_WIDTH } from "./homeWidth";
import { BAND_TITLE } from "@/lib/pageTitle";

/**
 * How a practice's client data is protected, as one plain list. Each line is
 * a fact about the app, not a promise.
 */
const ROWS = [
  { label: "Sensitive fields encrypted", value: "AES-256-GCM on the employer's FEIN and on Google Calendar tokens" },
  { label: "Database", value: "Convex, which holds a SOC 2 Type II report" },
  { label: "Session", value: `Signed out after ${IDLE_SIGN_OUT_MINUTES} minutes without activity${KEEP_SIGNED_IN_OPEN ? ", unless you choose to stay signed in on your own device" : ""}` },
  { label: "Isolation", value: "Each account's cases are visible to that account only" },
  { label: "Export", value: "Every case as CSV or JSON, at any time" },
];

export function SecuritySection() {
  return (
    // An ink band (`dark` resolves every token inside to the dark theme, so the
    // list reads on it unchanged), between the grey stakes and the lime close.
    <section id="security" aria-labelledby="security-title" className="dark bg-[#141414] text-foreground">
      <div className={`mx-auto ${HOME_WIDTH} px-4 py-16 sm:px-8 sm:py-20`}>
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center border-2 border-black bg-primary text-black">
            <LockKeyIcon weight="bold" className="size-6" />
          </span>{" "}
          <h2 id="security-title" className={BAND_TITLE}>
            Your client data, protected
          </h2>
        </div>{" "}
        {/* The drawing (a safe) is decorative: the list beside it states every fact. */}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-center [&>*]:min-w-0">
          <div>
            <RecordList rows={ROWS} />{" "}
            <p className="mt-6 text-base text-soft">We don&apos;t sell your data or train AI on it.</p>
          </div>{" "}
          <BoldPicture name="safe" framed className="mx-auto w-full max-w-[260px] p-4 lg:max-w-none" />
        </div>
      </div>
    </section>
  );
}
