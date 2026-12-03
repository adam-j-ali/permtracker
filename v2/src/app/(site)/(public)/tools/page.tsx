/**
 * The overview of the public data surface.
 *
 * The front door of the instrument: DOL's live position first, the queue
 * drawn as a tape, then
 * the calculators. The section nav on top makes every data page one click from
 * here and from each other.
 */

import type { Metadata } from "next";
import { CALCULATOR_PAGES } from "@/lib/siteMap";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";
import { CalendarCheckIcon, CurrencyDollarIcon, HourglassMediumIcon, IdentificationCardIcon, StackIcon } from "@phosphor-icons/react/ssr";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { buttonVariants } from "@/components/ui/button";

import { openGraphBase } from "@/lib/openGraphBase";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { QueueTape } from "@/components/tools/QueueTape";
import { getDolPosition } from "@/lib/db/dolPosition";
import { longDate } from "@convex/lib/months";
import { CaseLookupForm } from "@/components/tools/CaseLookupForm";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { uscisPublic } from "@/lib/uscis/torchClient";
import { DataTour } from "@/components/tools/DataTour";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { getI485Trend } from "@/lib/db/publicData";
import { formReached, type SampleMonthsDoc } from "@/lib/uscisSample";
import { softFail } from "@/lib/softRead";

const TITLE = "Live Data for Every Step to a Green Card";
const DESCRIPTION =
  "Where DOL's PERM queue and USCIS stand today: the months each is deciding, the waits and what's pending, from the agencies' figures and our daily checks.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tools" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/tools",
  },
}, "tools");

// Live figures on top; a day's window, like the other data pages.
// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
export const revalidate = 86400;

export default async function ToolsPage() {
  // Where DOL is: the month and the wage requests by our own check, DOL's average by its date (lib/db/dolPosition.ts).
  // Past PERM (Dec 2 2026): the months USCIS has reached by the USCIS board's rule, and USCIS's own I-485 inventory.
  const [where, monthsDoc, inventory] = await Promise.all([
    getDolPosition(),
    getSampleMonths().catch(softFail<SampleMonthsDoc | null>("tools/page.getSampleMonths", null)),
    getI485Trend().catch(softFail<{ asOf: string; total: number }[]>("tools/page.getI485Trend", [])),
  ]);
  const dolAsOf = formatAsOf(where.dolAsOf);
  const i485 = monthsDoc ? formReached(monthsDoc, "I-485")?.reached.month ?? null : null;
  const i765 = monthsDoc ? formReached(monthsDoc, "I-765")?.reached.month ?? null : null;
  const pending = inventory.at(-1) ?? null;
  const sampleDay = monthsDoc?.as_of ?? null;

  return (
    <>
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
      {/* The page's title on its own ink band (round 3, Oct 15 2026: a plain
          heading on the white ground read as a blank page), with DOL's date
          under it and DOL's three figures fastened to its foot. */}
      <header className="mt-8 shadow-hard sm:mt-10">
        <div className="dark relative border-2 border-black bg-[#141414] px-5 py-7 text-foreground sm:px-8 sm:py-9">
          <span aria-hidden="true" className="absolute left-0 top-0 h-1.5 w-24 bg-primary" />
          {/* NOT "Where the PERM backlog stands" - that is /perm-queue's H1, and
              this page shipped a byte-identical copy of it. Two pages competing
              on one headline is a duplicate-content signal, and the borrowed one
              described the wrong page anyway: this is the hub over every live
              figure and calculator, and the queue is one of the things it links
              to. The H1 now says what the page is, matching its own title. */}
          <h1 className="font-heading text-3xl font-bold leading-tight sm:text-5xl">
            Live data for every step
          </h1>{" "}
          {where.checkedOn || dolAsOf || sampleDay ? (
            <p className="mt-3 text-base text-soft sm:text-lg">
              {where.checkedOn ? `Read from DOL's case status on ${longDate(where.checkedOn)}. ` : ""}
              {dolAsOf ? `DOL's average as of ${dolAsOf}. ` : ""}
              {sampleDay ? `USCIS's cases from our daily sample, ${longDate(sampleDay)}.` : ""}
            </p>
          ) : null}
        </div>{" "}
        {/* DOL's position in three figures, then the case box: a person
            holding a case number outranks every aggregate below. */}
        {where.month || where.averageDays !== null || where.pwdPending !== null ? (
          <section aria-label="Live DOL position">
            <FigureRow className="border-t-0 shadow-none">
              <Figure kind={["measured", "official"] as const}
                tone="lime"
                label="DOL is deciding cases filed"
                icon={<CalendarCheckIcon weight="bold" />}
                value={formatMonth(where.month) ?? "Not published"}
                note="Analyst review, the queue nearly every case sits in."
              />
              <Figure kind="official"
                label="Average to a determination"
                icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                value={where.averageDays !== null ? `${where.averageDays} days` : "Not published"}
                note="Across cases DOL decided recently. An RFI or audit can make one case take longer."
              />
              <Figure kind={["measured", "official"] as const}
                label="Wage requests pending"
                icon={<CurrencyDollarIcon weight="bold" className="text-primary-text" />}
                value={where.pwdPending !== null ? where.pwdPending.toLocaleString("en-US") : "Not published"}
                note="Prevailing wage, the stage before recruitment."
              />
            </FigureRow>
          </section>
        ) : null}{" "}
        {i485 || i765 || pending ? (
          <section aria-label="Live USCIS position">
            <FigureRow className="border-t-0 shadow-none">
              <Figure kind="measured"
                tone="lime"
                label="USCIS has reached I-485s filed"
                icon={<StackIcon weight="bold" />}
                value={formatMonth(i485) ?? "Not counted yet"}
                note="The newest month it has decided at least half of, from our daily sample."
              />
              <Figure kind="measured"
                label="And work permits filed"
                icon={<IdentificationCardIcon weight="bold" className="text-primary-text" />}
                value={formatMonth(i765) ?? "Not counted yet"}
                note="The I-765, by the same rule."
              />
              <Figure kind="official"
                label="Employment-based I-485s pending"
                icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                value={pending ? pending.total.toLocaleString("en-US") : "Not published"}
                note={pending ? `USCIS's own inventory, as of ${formatAsOf(pending.asOf)}.` : "USCIS's own inventory."}
              />
            </FigureRow>
          </section>
        ) : null}
      </header>

      <section aria-labelledby="your-case" className="object mt-10 bg-sage p-5 sm:p-8">
        <h2 id="your-case" className="font-heading text-xl font-bold">
          Where&apos;s your case? When could it be decided?
        </h2>{" "}
        <p className="mt-1 max-w-xl text-base leading-relaxed text-foreground">
          A DOL case number or a USCIS receipt number: its status, where it stands and an estimate. Free, no account.
        </p>{" "}
        {/* Both numbers a person holds, side by side (Dec 3 2026: the hub took only a DOL case number, and the USCIS
            receipt and its block were three screens down in the tour). */}
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h3 className="font-heading text-lg font-bold">PERM, wage request or LCA</h3>{" "}
            <CaseLookupForm
              className="mt-2"
              label="Case number"
              compact
              source="data-hub"
              help={null}
              searchHref="/tools/perm-timeline-calculator"
              searchLabel="Estimate your wait from your filing month"
              flatFinder
            />
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold"><KeepWhole>{"USCIS: I-140, I-485, work permit and more"}</KeepWhole></h3>{" "}
            <UscisReceiptForm className="mt-2" compact live={uscisPublic()} />{" "}
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-base">
              <Link href="/uscis-receipt-blocks" className="link inline-flex min-h-11 items-center">
                Every receipt block
              </Link>{" "}
              <Link href="/uscis-processing-times" className="link inline-flex min-h-11 items-center">
                USCIS processing times
              </Link>{" "}
              <Link href="/case-search" className="link inline-flex min-h-11 items-center">
                Search every case
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* The queue as a tape: the one drawing that carries the mental model. */}
      {where.month ? (
        <section className="mt-10 border-2 border-border bg-tint p-5 sm:p-8">
          <h2 className="font-heading text-2xl font-bold">The queue, oldest first</h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            Every PERM waits in filing-month order.{" "}
            <Link href="/tools/perm-timeline-calculator" className="link">
              Find your month
            </Link>
            .
          </p>
          <QueueTape frontierMonth={where.month} className="mt-6" />
        </section>
      ) : null}



      <section className="mt-12 flex flex-wrap items-center justify-between gap-4 border-2 border-black bg-primary p-6 text-black shadow-hard sm:p-8">
        <div>
          <h2 className="font-heading text-2xl font-bold">All {CALCULATOR_PAGES.length} calculators</h2>{" "}
          <p className="mt-1 max-w-xl text-base">
            <KeepWhole>
              {"Decision times, the wage, I-140 and I-485 queues, priority dates, the whole green card dated from " +
                "your own case, and every statutory deadline."}
            </KeepWhole>
          </p>
        </div>{" "}
        <Link href="/calculators" className={buttonVariants({ variant: "outline", size: "lg" })}>
          Open the calculators
        </Link>
      </section>

    </div>{" "}
    {/* Every data page, group by group, each band beside a capture of the group's main page. */}
    <div className="mt-12">
      <DataTour />
    </div>{" "}
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <p className="mt-10 text-sm text-muted-foreground">
        Every figure&apos;s method is on{" "}
        <Link href="/methodology" className="link">
          the methodology page
        </Link>
        .
      </p>

      <section className="mt-12 grid [&>*]:min-w-0 grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="bg-sage p-6 sm:p-8 border-2 shadow-hard border-border">
          <p className="text-sm font-bold">For your own case</p>{" "}
          <h2 className="mt-2 font-heading text-xl font-bold">
            Get notified when DOL reaches your month
          </h2>{" "}
          <p className="mt-3 text-base leading-relaxed text-foreground">
            Set it on the{" "}
            <Link
              href="/perm-queue#wait"
              className="link"
            >
              processing times page
            </Link>
            , or on any case you check. Everything we send is listed on the{" "}
            <Link
              href="/email-preferences"
              className="link"
            >
              email preferences page
            </Link>
            .
          </p>
        </div>
        <div className="dark p-6 sm:p-8 border-2 shadow-hard border-black bg-[#141414] text-foreground">
          <p className="text-sm text-muted-foreground">For a caseload</p>{" "}
          <h2 className="mt-2 font-heading text-xl font-bold">Track every deadline in every case</h2>{" "}
          <p className="mt-3 text-base leading-relaxed text-soft">
            The deadline calculator&apos;s date math, applied to every case you run, with alerts and calendar sync.
            Free.
          </p>{" "}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/signup" className={buttonVariants({ variant: "outline" })}>
              Start tracking
            </Link>{" "}
            <Link href="/for-attorneys" className="link inline-flex min-h-11 items-center">
              What firms get
            </Link>
          </div>
        </div>
      </section>
    </div>
    </>
  );
}
