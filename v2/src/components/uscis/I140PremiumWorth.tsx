import { IntentLink } from "@/components/ui/intent-link";

import { PremiumClock } from "@/components/tools/PremiumClock";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { FEE_SCHEDULE } from "@/lib/perm";
import { premiumSpeed, type PremiumSpeedDoc } from "@/lib/premiumSpeed";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * When premium processing is worth its fee on an I-140: the three reasons it tends to be, each with the rule it rests
 * on, and the clock that works out the day USCIS must act by. Checked against eCFR on Sep 26 2026: 8 CFR
 * 214.2(h)(13)(iii)(E), 204.5(e), 205.1(a)(3)(iii)(C). The fee is the one schedule's (greenCardFees.ts), set by
 * 91 FR 1059 and in force since March 1, 2026.
 */
export function I140PremiumWorth({ speed = null }: { speed?: PremiumSpeedDoc | null }) {
  const view = premiumSpeed(speed);
  const usual = view ? ([view.low, view.high] as const) : null;
  return (
    <section id="premium-h" aria-labelledby="premium-title" className="mt-12 scroll-mt-24 border-2 border-border bg-tint p-6 shadow-hard sm:p-8">
      <h2 id="premium-title" className={SECTION_TITLE}>
        {`When premium processing is worth $${formatInt(FEE_SCHEDULE.i907I140)}`}
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        It buys a first decision within 15 business days (45 for multinational managers and national interest
        waivers). The priority date doesn&apos;t move, and a request for evidence stops the clock. It tends to
        pay for itself in three situations.{" "}
        <IntentLink href="/premium-processing" className="link">
          Every form&apos;s premium days and fee
        </IntentLink>{" "}
        are on one page.
      </p>{" "}
      <ol className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0">
        <li className="border-2 border-border bg-tint p-5">
          <p className="font-heading text-lg font-bold">
            <KeepWhole>{"The H-1B six years are running out"}</KeepWhole>
          </p>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            <KeepWhole>
              {"An approved I-140 is what lets H-1B status continue past six years, in steps of up to three " +
                "years, when no visa number is available (8 CFR 214.2(h)(13)(iii)(E))."}
            </KeepWhole>{" "}
            <IntentLink href="/tools/h1b-six-year-limit" className="link">
              Work out the date
            </IntentLink>
          </p>
        </li>{" "}
        <li className="border-2 border-border bg-tint p-5">
          <p className="font-heading text-lg font-bold">The worker might change jobs</p>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            <KeepWhole>
              {"After 180 days of approval, the employer withdrawing the I-140 doesn't undo it (8 CFR " +
                "205.1(a)(3)(iii)(C)), and the priority date carries to a new petition (8 CFR 204.5(e)). Premium " +
                "processing starts that clock sooner."}
            </KeepWhole>{" "}
            <IntentLink href="/tools/job-change-check#exact-days" className="link">
              Check a priority date
            </IntentLink>
          </p>
        </li>{" "}
        <li className="border-2 border-border bg-tint p-5">
          <p className="font-heading text-lg font-bold">The priority date is about to be current</p>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            <KeepWhole>
              {"If the bulletin reaches the date before a regular I-140 would be decided, premium can be the " +
                "difference between filing the green card application this month or later."}
            </KeepWhole>{" "}
            <IntentLink href="/tools/i485-queue-position" className="link">
              Is it current?
            </IntentLink>
          </p>
        </li>
      </ol>{" "}
      <PremiumClock usual={usual} />{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        <KeepWhole>
          {"Otherwise, a priority date that's years from current gains little from a faster I-140. The fee is " +
            "the one in force since March 1, 2026 (91 FR 1059). This is general information. It isn't advice on " +
            "a particular case."}
        </KeepWhole>
      </p>
    </section>
  );
}
