import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { BellRingingIcon, CheckIcon, EyeIcon, PuzzlePieceIcon, UserPlusIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CHROME_STORE_URL } from "@/lib/extensionStore";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The three steps, each tile in its meaning's colour: lime for the one thing to do, blue for the tool, ink for the result. */
const STEPS = [
  {
    icon: UserPlusIcon,
    title: "Make a free account",
    text: "Your road, your numbers and your alerts in one place.",
    tile: "bg-primary text-primary-foreground",
  },
  {
    icon: PuzzlePieceIcon,
    title: CHROME_STORE_URL ? "Add the PERM Tracker extension to Chrome" : "Add the PERM Tracker extension to Chrome, soon",
    text: "It reads only what your own USCIS account page receives, and removes your name, A-Number and other details first.",
    tile: "bg-data-info text-white",
  },
  {
    icon: BellRingingIcon,
    title: "Open your USCIS account as you always do",
    text: "Each update lands on your road with what its code means, and we tell you when one comes.",
    tile: "bg-foreground text-background",
  },
] as const;

/**
 * An example of what lands on a road, each update in the status colour code (yellow while waiting, green approved), the
 * quiet one marked in the blue information accent. Labelled an example: the dates and updates are illustrative.
 */
const EXAMPLE = [
  { day: "Nov 4", what: "Fingerprints taken", code: null, dot: "bg-data-warn", quiet: false },
  { day: "Nov 4", what: "Database checks received", code: "FTA0", dot: "bg-data-warn", quiet: true },
  { day: "Dec 8", what: "Case approved", code: null, dot: "bg-data-good", quiet: false },
] as const;

function ExampleRoad() {
  return (
    <figure className="border-2 border-foreground bg-card" aria-label="An example of updates on a road">
      <figcaption className="flex items-center justify-between gap-2 bg-foreground px-4 py-2 text-sm font-semibold text-background">
        <span>
          <KeepWhole>Your road: the I-485</KeepWhole>
        </span>{" "}
        <span className="font-normal opacity-80">Example</span>
      </figcaption>{" "}
      <ol className="divide-y-2 divide-border">
        {EXAMPLE.map((u) => (
          <li key={u.what} className="flex items-start gap-3 px-4 py-3">
            <span aria-hidden="true" className={cn("mt-1.5 size-3 shrink-0", u.dot)} />{" "}
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold">{u.what}</span>{" "}
                {u.code ? <span className="border-2 border-foreground px-1.5 font-mono text-xs font-bold">{u.code}</span> : null}{" "}
                {u.quiet ? (
                  <span className="inline-flex items-center gap-1 bg-soft-info px-1.5 py-0.5 text-xs font-semibold text-data-info-ink">
                    <EyeIcon aria-hidden="true" weight="bold" className="size-3.5" />
                    Quiet update, no notice sent
                  </span>
                ) : null}
              </span>{" "}
              <span className="block font-mono text-sm text-soft">{u.day}</span>
            </span>
          </li>
        ))}
      </ol>{" "}
      <p className="flex items-center gap-2 border-t-2 border-foreground bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
        <CheckIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
        An email came with the change
      </p>
    </figure>
  );
}

/**
 * The way to have your USCIS account read for you (an account and the extension), with a picture of what lands on a
 * road. It sits under the paste, which works today with neither. The steps are a sequence, so they're numbered.
 */
export function AccountReaderInvite() {
  return (
    <section aria-labelledby="reader-invite-h" className="object mt-12 p-5 sm:p-7">
      <div className="grid grid-cols-1 gap-8 [&>*]:min-w-0 lg:grid-cols-[1.2fr_1fr] lg:items-start">
        <div>
          <h2 id="reader-invite-h" className={SECTION_TITLE}>
            {CHROME_STORE_URL ? "Let your account read it for you" : "Soon, your account can read it for you"}
          </h2>{" "}
          <ol className="mt-5 space-y-4">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <li key={s.title} className="flex gap-4">
                  <span className={cn("flex size-12 shrink-0 flex-col items-center justify-center border-2 border-foreground", s.tile)}>
                    <span className="font-mono text-xs font-bold leading-none">{i + 1}</span>{" "}
                    <Icon aria-hidden="true" weight="bold" className="mt-0.5 size-5" />
                  </span>{" "}
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold leading-snug">
                      <KeepWhole>{s.title}</KeepWhole>
                    </span>{" "}
                    <span className="mt-1 block text-base text-soft">
                      <KeepWhole>{s.text}</KeepWhole>
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>{" "}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/signup?side=waiting" className={cn(buttonVariants({ size: "lg" }), "min-h-11")}>
              Make a free account
            </Link>{" "}
            <Link href="/login?next=%2Fdashboard" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}>
              Sign in
            </Link>{" "}
            <IntentLink href="/extension" className="link inline-flex min-h-11 items-center text-base">
              About the extension
            </IntentLink>
          </div>
        </div>{" "}
        <ExampleRoad />
      </div>
    </section>
  );
}
