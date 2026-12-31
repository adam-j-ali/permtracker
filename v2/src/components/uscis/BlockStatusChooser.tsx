"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";

import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import ShareButtons from "@/components/content/ShareButtons";
import { ShareLine } from "@/components/updates/ShareLine";
import { splitShareLine } from "@/lib/shareWords";
import { BlockFormsCard } from "@/components/uscis/BlockFormsCard";
import { BlockStatusCard } from "@/components/uscis/BlockStatusCard";
import { BlockStatusKey } from "@/components/uscis/BlockStatusKey";
import { BLOCK_FORM_EVENT } from "@/components/uscis/useBlockForm";
import {
  BLOCK_FORM_WORDS,
  blockShareLineMany,
  decidedOn,
  formPicksHash,
  readFormPicks,
  togglePick,
  type BlockFormChoice,
} from "@/lib/uscisSample";
import { formDays, weekApproved, type ApprovalDays } from "@/lib/blockDays";
import { FIELD_BOX } from "@/lib/fieldBox";

// The card as a picture, drawn only when asked for, so the block pages don't carry the drawing code.
const BlockPicture = dynamic(() => import("@/components/uscis/BlockPicture").then((m) => m.BlockPicture), {
  ssr: false,
  loading: () => <p className="text-base">Drawing the picture&hellip;</p>,
});

/** The commonest forms that get a button of their own beside every form together. */
const QUICK = 5;

/**
 * A receipt block's card with a choice of forms: every form together, one form (people pass around one form's picture,
 * a block's work permits, Nov 26 2026), or several at once, one bar each in the same frame (Nov 27 2026). Each form's button turns it on or off. The picks go in the address (#form=I-485,I-765), so a shared
 * link opens on them, and the share line under the card names each form's own figures.
 */
export function BlockStatusChooser({
  block,
  asOf,
  every,
  choices,
  lines,
  received,
  blockCases,
  blockNumbers,
  estimated,
  noun,
  stepLinks,
  days,
  below,
}: {
  block: string;
  asOf: string;
  every: boolean;
  choices: BlockFormChoice[];
  /** Each choice's line to paste into a chat, by its key. */
  lines: Record<string, string>;
  received?: { from: string; to: string };
  /** The block's cases of every form. */
  blockCases?: number;
  /** How many receipt numbers the block spans (100,000 for IOE, 10,000 for a center's lockbox count). */
  blockNumbers?: number;
  /** The page shows each form's estimated share below the card; false for a block the estimate doesn't reach yet. */
  estimated?: boolean;
  /** What the numbers are called in the card's caption: a block (the default), or a range that isn't one. */
  noun?: "block" | "range";
  /** The status pages the key's waiting steps link to, by the step's name. */
  stepLinks?: Readonly<Record<string, string>>;
  /** The approvals each day by form (packApprovalDays), when the block's days can be counted. */
  days?: ApprovalDays | null;
  /** What sits right under the card, before its key and share line. */
  below?: ReactNode;
}) {
  const [picks, setPicks] = useState<string[]>(["all"]);
  const [missing, setMissing] = useState<string[]>([]);
  useEffect(() => {
    const read = readFormPicks(window.location.hash, choices);
    setPicks(read.picks);
    setMissing(read.missing);
  }, [choices]);
  const choose = (k: string) => {
    const next = togglePick(picks, k);
    setPicks(next);
    setMissing([]);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${formPicksHash(next)}`);
    // The blocks-either-side chart and the follow form lower on the page follow the first form picked.
    window.dispatchEvent(new CustomEvent(BLOCK_FORM_EVENT, { detail: next[0] ?? "all" }));
  };
  const shown = useMemo(() => picks.map((k) => choices.find((c) => c.key === k)).filter((c): c is BlockFormChoice => Boolean(c)), [picks, choices]);
  const first = shown[0] ?? choices[0];
  if (!first) return null;
  const on = new Set(shown.map((c) => c.key));
  // Every form together and the commonest few as buttons, the rest in one list: a block can hold 20 forms, and a
  // button each pushed the card a screen down on a phone. A form picked from the list joins the buttons, so it can be
  // taken off again. On a phone a button shows the form's number and count.
  const quick = choices.slice(0, QUICK + 1);
  const more = choices.slice(QUICK + 1);
  const buttons = [...quick, ...more.filter((c) => on.has(c.key))];
  const offList = more.filter((c) => !on.has(c.key));
  const noteFor = (form: string) => {
    const parent = decidedOn(form);
    if (!parent) return undefined;
    return (
      <DecidedOnNote
        form={form}
        parent={parent}
        onShowParent={choices.some((c) => c.key === parent) && !on.has(parent) ? () => choose(parent) : undefined}
      />
    );
  };
  const daysOf = (form: string) => formDays(days, form);
  const line = shown.length > 1 ? blockShareLineMany(block, asOf, shown, { every, received }, (form) => weekApproved(daysOf(form))) : (lines[first.key] ?? "");
  const toShare = splitShareLine(line);
  return (
    <div>
      {choices.length > 1 ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={`Which forms in ${block}`}>
            {buttons.map((c) => (
              <Fragment key={c.key}>
                <li>
                  <button
                    type="button"
                    aria-pressed={on.has(c.key)}
                    onClick={() => choose(c.key)}
                    className={choiceVariants({ on: on.has(c.key) })}
                  >
                    <span>
                      {c.key === "all" ? "All forms" : c.key}
                      {c.key !== "all" && BLOCK_FORM_WORDS[c.key] ? (
                        <span className="hidden sm:inline">, {BLOCK_FORM_WORDS[c.key]}</span>
                      ) : null}
                    </span>{" "}
                    <span className="font-mono tabular-nums">{c.mix.total.toLocaleString("en-US")}</span>
                  </button>
                </li>{" "}
              </Fragment>
            ))}
          </ul>{" "}
          {offList.length ? (
            <label className="flex w-full min-w-0 items-center gap-2 text-sm font-bold sm:w-auto">
              <span className="shrink-0">More forms</span>{" "}
              <select
                value=""
                onChange={(e) => e.target.value && choose(e.target.value)}
                className={`w-full max-w-full flex-1 sm:w-auto sm:flex-none ${FIELD_BOX}`}
              >
                <option value="">{on.has("all") ? "Pick one" : "Add one"}</option>
                {offList.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label} ({c.mix.total.toLocaleString("en-US")})
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}{" "}
      {missing.length ? (
        <p className="mb-4 text-base text-muted-foreground" role="status">
          {keepWhole(missing.map((f) => `Too few ${f} cases checked in ${block} to show.`).join(" "))}
        </p>
      ) : null}{" "}
      {shown.length > 1 ? (
        <BlockFormsCard
          block={block}
          asOf={asOf}
          picks={shown}
          every={every}
          received={received}
          blockNumbers={blockNumbers}
          noun={noun}
          daysOf={daysOf}
          notes={Object.fromEntries(shown.flatMap((c) => (decidedOn(c.key) ? [[c.key, noteFor(c.key)]] : [])))}
        />
      ) : (
        <BlockStatusCard
          block={block}
          asOf={asOf}
          mix={first.mix}
          every={every}
          form={first.key === "all" ? undefined : first.key}
          received={received}
          blockCases={blockCases}
          blockNumbers={blockNumbers}
          estimated={estimated}
          noun={noun}
          days={daysOf(first.key)}
          note={noteFor(first.key)}
        />
      )}{" "}
      {below}{" "}
      <BlockStatusKey mixes={(shown.length ? shown : [first]).map((c) => c.mix)} links={stepLinks} />{" "}
      <ShareLine
        className="mt-5"
        line={line}
        day={asOf}
        event="block_line_shared"
        apps={false}
        picture={<BlockPicture block={block} asOf={asOf} picks={shown.length ? shown : [first]} every={every} received={received} noun={noun} days={days} line={line} />}
      />{" "}
      <div className="mt-3">
        <ShareButtons title={toShare.words || `USCIS receipt ${noun} ${block}`} url={toShare.path ?? `/uscis-receipt-blocks/${block}`} />
      </div>
    </div>
  );
}

/**
 * How to read a form whose own receipt USCIS's public page almost never moves (the I-485J). USCIS decides it on its own
 * (Policy Manual Vol 7 Part E Ch 5), often before the I-485, and the decision shows in the person's account: people who
 * filed online report the J closed there with an approval notice under Documents, while the public page keeps "Case Was
 * Received" (on Nov 30 2026, every one of 1,252 sampled J's whose I-485 was approved still read it). So the note says
 * that "Received" here isn't "pending", and offers the I-485's own figures.
 */
function DecidedOnNote({ form, parent, onShowParent }: { form: string; parent: string; onShowParent?: () => void }) {
  return (
    <>
      <p>
        {keepWhole(`An ${form} is sent in with an ${parent}, and USCIS's public page almost never moves its receipt. Across every block we've checked, nearly every ${form} receipt still reads "Case Was Received", even after the ${parent} filed with it was approved.`)}
      </p>{" "}
      <p className="mt-2">
        {keepWhole(`USCIS does decide an ${form} on its own, sometimes months before the ${parent}, and the answer shows in your own USCIS account. People who filed online report theirs shown as "Case closed", with an approval notice under Documents. So "Case Was Received" here doesn't mean it's still pending.`)}
      </p>{" "}
      {onShowParent ? (
        <button type="button" className="link mt-2 min-h-11 text-left font-bold" onClick={onShowParent}>
          {`Show the ${parent} figures`}
        </button>
      ) : null}
    </>
  );
}
