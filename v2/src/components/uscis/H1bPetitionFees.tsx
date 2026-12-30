import { IntentLink } from "@/components/ui/intent-link";

import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { formatAsOf } from "@/lib/dolFormat";
import { formatDollars } from "@/lib/format";
import { H1B_FEE_ENTRY, H1B_FEE_RULES, h1bPetitionFees } from "@/lib/h1bPetitionFees";
import { cfr20, ecfr } from "@/lib/h1bTransfer";
import { FEE_SCHEDULE as S } from "@/lib/perm";

import { H1bFeeCalculator } from "./H1bFeeCalculator";

export const H1B_FEES_ID = "h1b-fees";

const LEAST = h1bPetitionFees({ size: "up-to-25", kind: "exempt", filing: "new" }).total;
const COMPANY = h1bPetitionFees({ size: "over-25", kind: "company", filing: "new" }).total;
const WAGE_COSTS = cfr20("655.731", "(c)(9)");
const TRAINING_FEE = cfr20("655.731", "(c)(10)(ii)");
const FEE_RULE = ecfr("8 CFR 106.2(c)", 8, "I/subchapter-B/part-106", "106.2", "(c)");

/**
 * Every fee an H-1B petition carries, added up for the reader's own case, under the I-129's own fee. The form page's
 * facts give the form's fee alone, less than a quarter of what a company over 25 employees sends. No amount is typed here.
 */
export function H1bPetitionFees() {
  return (
    <section id={H1B_FEES_ID} aria-labelledby="h1b-fees-h" className="mt-8 scroll-mt-24">
      <h3 id="h1b-fees-h" className="font-heading text-xl font-bold">
        <KeepWhole>What an H-1B petition costs in all</KeepWhole>
      </h3>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed">
        <KeepWhole>{`${formatDollars(COMPANY)} on paper for a company with over 25 employees, down to ${formatDollars(LEAST)} for a nonprofit school. That's for a first H-1B, or one with a new employer.`}</KeepWhole>
      </p>{" "}
      <H1bFeeCalculator />{" "}
      <h4 className="mt-6 font-heading text-lg font-semibold">Who pays</h4>{" "}
      <p className="mt-1 max-w-3xl text-base leading-relaxed">
        <KeepWhole>{"The employer. It files the petition, so it can't take the fees, or its attorney's bill, out of the wage it has to pay the worker ("}</KeepWhole>
        <NewTabLink href={WAGE_COSTS.href} inline>{WAGE_COSTS.label}</NewTabLink>
        {"). The training fee is stricter: the worker can't pay any part of it, even by choice ("}
        <NewTabLink href={TRAINING_FEE.href} inline>{TRAINING_FEE.label}</NewTabLink>
        {")."}
      </p>{" "}
      <h4 className="mt-6 font-heading text-lg font-semibold">What else can come up</h4>{" "}
      <ul className="mt-1 max-w-3xl list-disc space-y-2 pl-5 text-base leading-relaxed">
        <li>
          <b>Before a lottery case:</b>{" "}
          {`${formatDollars(S.h1bRegistration)} to register each worker in the `}
          <IntentLink href="/h1b-lottery-odds" className="link"><KeepWhole>H-1B lottery</KeepWhole></IntentLink>.
        </li>{" "}
        <li>
          <b>If the employer wants a faster answer:</b>{" "}
          {`${formatDollars(S.i907I129)} for `}
          <IntentLink href="/premium-processing" className="link">premium processing</IntentLink>.
        </li>{" "}
        <li>
          <b>The $100,000 payment:</b>{" "}
          <KeepWhole>
            {`USCIS isn't collecting it as of ${formatAsOf(S.h1bReadIso)}. A federal court struck down its guidance on June 8, 2026, and USCIS says it still plans to collect if that order is lifted. It applied to workers outside the US without a valid H-1B visa, and to petitions asking USCIS to notify a consulate or a port of entry.`}
          </KeepWhole>
        </li>
      </ul>{" "}
      <p className="mt-3 text-base">
        <IntentLink href="/tools/job-change-check#h1b-transfer" className="link inline-flex min-h-11 items-center">
          <KeepWhole>Changing H-1B employers, step by step</KeepWhole>
        </IntentLink>
      </p>{" "}
      <FinePrint summary="Where these come from" className="mt-2">
        <p>
          <KeepWhole>
            {`Amounts from USCIS's fee schedule (Form G-1055), edition ${S.edition}, and which are due from its page on H and L filing fees and 8 CFR 106.2, read ${formatAsOf(S.h1bReadIso)}. Staff are counted as full-time equivalents in the US, affiliates and subsidiaries included. An amended petition that doesn't extend the stay leaves out the training fee and the 9-11 Biometric Fee. Attorney fees aren't in it. USCIS can change a fee, so check its page before you file.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2 flex flex-wrap gap-x-4">
          <NewTabLink href={H1B_FEE_ENTRY} className="link inline-flex min-h-11 items-center"><KeepWhole>H-1B fees in USCIS&apos;s schedule</KeepWhole></NewTabLink>{" "}
          <NewTabLink href={H1B_FEE_RULES} className="link inline-flex min-h-11 items-center"><KeepWhole>{"USCIS's page on H and L filing fees"}</KeepWhole></NewTabLink>{" "}
          <NewTabLink href={FEE_RULE.href} className="link inline-flex min-h-11 items-center">{FEE_RULE.label}</NewTabLink>
        </p>
      </FinePrint>
    </section>
  );
}
