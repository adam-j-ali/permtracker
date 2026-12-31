import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { FoldCaret } from "@/components/data/Fold";
import { keepWhole } from "@/components/ui/keep-whole";
import { BLOCK_MIX_GROUPS, NOT_UPDATED_LABEL, type BlockMix } from "@/lib/uscisSample";

/** What each of the chart's groups holds, in the words beside its own colour (scripts/data/status_groups.json). */
const GROUP_MEANS: Record<(typeof BLOCK_MIX_GROUPS)[number]["key"], string> = {
  approved: "USCIS approved it, or moved on to the card or the State Department (“sent to the Department of State”).",
  denied: "USCIS said no.",
  rfe: "USCIS asked for more evidence, or gave a last chance to answer before denying.",
  withdrawn: "Withdrawn by whoever filed it, or treated as abandoned.",
  other: "Closed, rejected, revoked and other endings.",
  waiting: "Not decided yet.",
};

/** The waiting steps' rows, in USCIS's own words where it has them. */
const STEP_MEANS: Record<string, string> = {
  Received: "USCIS has it, and its page shows no later step.",
  "Being processed": "USCIS's page says it's processing or “actively reviewing” it, without saying what that involves.",
  "Interview scheduled": "USCIS has set an interview.",
  "Evidence answered": "USCIS got the answer to its request for more evidence.",
  "Other waiting steps": "Fingerprints taken, a move to another office and other steps on the way.",
};

/** The status each waiting step is chiefly, in USCIS's own title: what its name in the key can link to. */
export const STEP_TITLES: Readonly<Record<string, string>> = {
  Received: "Case Was Received and A Receipt Notice Was Sent",
  "Being processed": "USCIS Is currently Processing the Case",
  "Interview scheduled": "Interview Was Scheduled",
  "Evidence answered": "Response To USCIS' Request For Evidence Was Received",
};

/**
 * How to read the block's chart, folded under it: each group and waiting step the chart shows, with what it holds.
 * A form whose page USCIS never moves has no waiting steps to explain, so its waiting group is left out.
 */
export function BlockStatusKey({ mixes, links }: { mixes: readonly BlockMix[]; links?: Readonly<Record<string, string>> }) {
  const waiting = mixes.flatMap((m) => m.groups.filter((g) => g.key === "waiting"));
  const stuck = waiting.length > 0 && waiting.every((g) => g.label === NOT_UPDATED_LABEL);
  const groups = BLOCK_MIX_GROUPS.filter(
    (g) => mixes.some((m) => m.groups.some((x) => x.key === g.key)) && !(g.key === "waiting" && stuck),
  );
  const steps = stuck ? [] : Object.keys(STEP_MEANS).filter((s) => mixes.some((m) => m.waiting.some((w) => w.label === s)));
  return (
    <details className="group/fold mt-4 max-w-3xl">
      <summary className="link inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-base">
        What these words mean{" "}
        <FoldCaret />
      </summary>{" "}
      <ul className="mt-2" aria-label="What the chart's groups mean">
        {groups.map((g) => (
          <Fragment key={g.key}>
            <li className="flex gap-3 border-t-2 border-border py-3 text-base leading-snug">
              <span aria-hidden="true" className={`mt-0.5 size-4 shrink-0 border-2 border-border ${g.fill}`} />{" "}
              <span>
                <b>{g.label}.</b> {keepWhole(GROUP_MEANS[g.key])}
              </span>
            </li>{" "}
          </Fragment>
        ))}
      </ul>{" "}
      {steps.length > 0 ? (
        <>
          <p className="border-t-2 border-border pt-3 text-base font-bold">The waiting steps</p>{" "}
          <ul className="mt-1">
            {steps.map((s) => (
              <Fragment key={s}>
                <li className="py-1.5 text-base leading-snug">
                  {links?.[s] ? (
                    <IntentLink href={links[s]} className="link inline-flex min-h-11 items-center font-bold">
                      {s}
                    </IntentLink>
                  ) : (
                    <b>{s}.</b>
                  )}{" "}
                  {keepWhole(STEP_MEANS[s]!)}
                </li>{" "}
              </Fragment>
            ))}
          </ul>
        </>
      ) : null}{" "}
      <p className="mt-2 text-base">
        <Link href="/uscis-case-statuses" className="link inline-flex min-h-11 items-center">
          Every USCIS status, explained
        </Link>
      </p>
    </details>
  );
}
