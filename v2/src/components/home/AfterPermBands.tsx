import Link from "next/link";
import { ChartLineUpIcon, ShareNetworkIcon } from "@phosphor-icons/react/ssr";

import { SectionNext } from "@/components/board/perm/BoardParts";
import { StepBothSources } from "@/components/community/StepBothSources";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { ReachedMonthCard } from "@/components/uscis/ReachedMonthCard";
import type { DecidedMonth } from "@/lib/uscisSample";

/**
 * The homepage past PERM (Dec 2 2026), in the order people come for it: a USCIS receipt and where USCIS is with each
 * form; how long each step after PERM is taking, from the agencies and from the people waiting, with the field offices
 * and the consulates; then their own dates to compare and share. Each band is a short summary of what its full pages
 * hold, with the links to them: every figure here is one those pages print, from the same records.
 */

/** One form's "which receipt month USCIS has reached" card, as the USCIS board draws it. */
export interface HomeReached {
  form: string;
  name: string;
  reached: DecidedMonth;
  next: DecidedMonth | null;
  blocks: [string, string] | null;
}

export function UscisBand({ reached }: { reached: readonly HomeReached[] }) {
  return (
    <section aria-labelledby="home-uscis-h" className="border-b-3 border-border">
      <div className={`mx-auto ${HOME_WIDTH} px-4 py-12 sm:px-8 sm:py-16`}>
        <h2 id="home-uscis-h" className="font-heading text-2xl font-bold sm:text-3xl">
          Your USCIS receipt, and where USCIS is
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-soft">
          Type a receipt to see the last status our sample saw for it and how the cases near it are moving. Each card is
          the newest receipt month USCIS has decided at least half of.
        </p>{" "}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] [&>*]:min-w-0">
          <div className="object p-5 sm:p-6">
            <h3 className="font-heading text-xl font-bold leading-tight">Check a USCIS receipt</h3>{" "}
            <UscisReceiptForm className="mt-4" />
          </div>{" "}
          {reached.length ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              {reached.map((r) => (
                <ReachedMonthCard key={r.form} form={r.form} name={r.name} reached={r.reached} next={r.next} blocks={r.blocks} />
              ))}
            </div>
          ) : null}
        </div>{" "}
        <SectionNext
          label="More on USCIS receipts"
          steps={[
            { href: "/uscis-receipt-blocks", label: "Every receipt month and block" },
            { href: "/uscis-receipt-blocks#follow-title", label: "Email me when my block moves" },
            { href: "/after-perm", label: "USCIS and visas, step by step" },
          ]}
        />
      </div>
    </section>
  );
}

export function StepsBand() {
  return (
    <section aria-label="The steps after PERM" className="bg-tint border-b-3 border-border">
      <div className={`mx-auto ${HOME_WIDTH} px-4 py-12 sm:px-8 sm:py-16`}>
        {/* The agencies' headline figures only: people's reported steps are a long list, and their page holds it. */}
        <StepBothSources
          groups={["i140", "i485", "consular"]}
          here="/"
          id="home-steps"
          reported={false}
          title="The steps after PERM, by the agencies' own figures"
          lede="The newest count each agency publishes for its step, with its date. The waits people report are on their own page."
        />{" "}
        <SectionNext
          label="Timelines, field offices and consulates"
          steps={[
            { href: "/green-card-timelines", label: "Reported green card timelines" },
            { href: "/i485-by-field-office", label: "I-485 by field office" },
            { href: "/consular-posts#interview", label: "When will my interview be scheduled?" },
          ]}
        />
      </div>
    </section>
  );
}

const OWN = [
  {
    href: "/tools/green-card-timeline",
    title: "Compare your own dates",
    line: "Every step dated from your own dates, with the fees.",
    Icon: ChartLineUpIcon,
  },
  {
    href: "/green-card-timelines#share",
    title: "Share your timeline",
    line: "Add your dates to the figures everyone reads. Each timeline is checked before it counts.",
    Icon: ShareNetworkIcon,
  },
] as const;

export function ShareYoursBand() {
  return (
    <section aria-labelledby="home-yours-h" className="border-b-3 border-border">
      <div className={`mx-auto ${HOME_WIDTH} px-4 py-12 sm:px-8 sm:py-16`}>
        <h2 id="home-yours-h" className="font-heading text-2xl font-bold sm:text-3xl">
          Compare and share your own
        </h2>{" "}
        <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {OWN.map(({ href, title, line, Icon }) => (
            <li key={href}>
              <Link href={href} className="object group flex h-full min-h-11 gap-4 p-5 hover:bg-tint">
                <Icon aria-hidden="true" weight="bold" className="mt-0.5 size-7 shrink-0 text-primary-text" />{" "}
                <span>
                  <span className="block font-heading text-lg font-bold leading-snug group-hover:underline">{title}</span>{" "}
                  <span className="mt-1 block text-base leading-snug text-soft">{line}</span>
                </span>
              </Link>{" "}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
