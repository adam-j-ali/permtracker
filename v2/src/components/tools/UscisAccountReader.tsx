"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { LockSimpleIcon } from "@phosphor-icons/react";

import { ShareTimeline } from "@/components/community/ShareTimeline";
import { TimelinePictureSvg } from "@/components/tools/TimelinePictureSvg";
import { TimelinePictures } from "@/components/tools/TimelinePictures";
import { Button } from "@/components/ui/button";
import { ChoiceBox } from "@/components/ui/time-frame";
import { keepWhole } from "@/components/ui/keep-whole";
import { AccountAnswerLinks } from "@/components/uscis/AccountAnswerLinks";
import { AccountFindings } from "@/components/uscis/AccountFindings";
import { AccountInput } from "@/components/uscis/AccountInput";
import { InsideAppLine } from "@/components/uscis/InsideAppLine";
import type { TimelineInput } from "@/lib/communityTimeline";
import { easternDay } from "@/lib/time";
import { exampleCard, pictureAlt, picturesFromAccount } from "@/lib/timelinePicture";
import { layoutPicture } from "@/lib/timelinePictureLayout";
import { accountExamples } from "@/lib/uscis/accountExamples";
import { timelineFrom } from "@/lib/uscis/accountReader";
import type { GroupFigures } from "@/lib/uscis/accountWait";
import type { PasteSource } from "@/lib/uscis/pastedAnswers";
import { PASTED_SAVE_PATH, PASTED_SIGN_IN_PATH, carryPasted } from "@/lib/uscis/pastedCarry";
import { detailWords } from "@/lib/uscis/pastedDetails";
import { readPaste } from "@/lib/uscis/pastedInput";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { andWords } from "@convex/lib/format";

/**
 * Two steps: open your case at USCIS from its receipt number (AccountAnswerLinks), then paste what it shows, or choose
 * its files. Each update shows by date with what its code is known to mean; share it as a picture per form, and add
 * them to your timeline if you want to.
 *
 * NOTHING LEAVES THE BROWSER. The paste is read by src/lib/uscis/accountReader.ts in this tab: no request carries any
 * of it, nothing is stored, and the box and the results are marked so analytics never records them (`ph-no-capture`).
 * The pictures (TimelinePictures) are drawn in this tab too, record no analytics event here, and fetch only the site's
 * own font files.
 *
 * Saving is the person's own separate yes (plan M, from USCIS's account terms). "Add these to my timeline" only fills
 * the form below. The form's save (ShareTimeline, the one every timeline uses) then asks SAVE_CONSENT, unticked, and
 * sends nothing until it's ticked. What it can send is timelineFrom's: each update's day, form and code, and the
 * I-485's center and filing day. Never the receipt number, the name, the A-Number, the birthday or the address.
 *
 * The box takes a paste, files or both (AccountInput), and everything read about each case shows in one card
 * (AccountFindings): src/lib/uscis/pastedInput.ts says what's read and what a save may carry.
 */

/** The yes the form asks before it saves the updates, and its line on what's kept and how to delete it. */
const SAVE_CONSENT = {
  label: "Save the updates from my USCIS account with my timeline",
  note:
    "We keep only each update's day, form and code, with your I-485's service center and the day USCIS received it. " +
    "We never keep your name, A-Number, date of birth, address or receipt number. Once we've checked your timeline, it " +
    "counts toward the anonymous figures, and we never sell it. After you save, Remove my timeline deletes it at any time.",
} as const;
/** "2 cases, 9 updates", or the cases alone when the paste held no update. */
function foundLine(cases: number, updates: number): string {
  const c = `${cases} ${cases === 1 ? "case" : "cases"}`;
  return updates === 0 ? c : `${updates} ${updates === 1 ? "update" : "updates"} on ${c}`;
}

/** A step's number and title: the two are a sequence, so they're numbered. */
function StepTitle({ id, n, children }: { id: string; n: number; children: React.ReactNode }) {
  return (
    <h2 id={id} className={cn(CARD_TITLE, "flex items-center gap-3")}>
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center bg-foreground text-lg text-background">
        {n}
      </span>{" "}
      <span>
        <span className="sr-only">{`Step ${n}: `}</span>
        {children}
      </span>
    </h2>
  );
}

const EXAMPLE = exampleCard();
const EXAMPLE_LAYOUT = layoutPicture(EXAMPLE);
const EXAMPLE_ALT = pictureAlt(EXAMPLE);

/**
 * `help`: what to do when a USCIS page doesn't open or looks strange, drawn under the first step. `group`: what we hold
 * on everyone who filed the same month, by form, so a case's wait is set beside it with nothing asked of a server.
 */
export function UscisAccountReader({ help, group = null }: { help?: React.ReactNode; group?: GroupFigures | null }) {
  const uid = useId();
  const today = easternDay();
  const [sources, setSources] = useState<PasteSource[]>([]);
  const [noRoom, setNoRoom] = useState(false);
  const [prefill, setPrefill] = useState<TimelineInput | null>(null);
  const reading = useMemo(() => readPaste(sources, today), [sources, today]);
  const examples = useMemo(() => accountExamples(today), [today]);
  const example = sources.length === 1 ? examples.find((e) => e.text === sources[0]!.text) : undefined;
  const isExample = !!example;
  const updates = reading.cases.reduce((n, c) => n + c.updates.length, 0);
  // A picture per form, made in this tab from the reading: never the receipt number, never anything sent.
  const pictures = useMemo(() => picturesFromAccount(reading.cases, today), [reading, today]);
  const hasOffice = reading.reads.some((r) => r.office && r.form === "I-485");
  const saves = [
    ...(reading.reads.some((r) => r.updates.length > 0) ? ["the updates"] : []),
    ...(hasOffice ? ["the field office"] : []),
    ...detailWords(reading.reads),
  ];
  // The example is made up: it shows how a reading looks, and there's nothing of it to keep.
  const canSave = saves.length > 0 && !isExample;
  const canShare = updates > 0 && !isExample;
  const saveToCase = (path: string) => {
    if (carryPasted(reading.reads)) window.location.assign(path);
    else setNoRoom(true);
  };

  return (
    <div className="ph-no-capture" data-ph-no-capture>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <section id="get" aria-labelledby={`${uid}-get-h`} className="object scroll-mt-28 p-4 sm:p-6">
          <StepTitle id={`${uid}-get-h`} n={1}>
            Open your case at USCIS
          </StepTitle>{" "}
          <InsideAppLine />{" "}
          <div className="mt-4">
            <AccountAnswerLinks />
          </div>{" "}
          {help}
        </section>{" "}
        <section aria-labelledby={`${uid}-paste-h`} className="object p-4 sm:p-6">
          <StepTitle id={`${uid}-paste-h`} n={2}>
            Paste what it shows
          </StepTitle>{" "}
          <div className="mt-4">
            <AccountInput
              sources={sources}
              onSources={(next) => {
                setSources(next);
                setPrefill(null);
              }}
              problems={reading.problems}
              label="Paste what your USCIS account shows"
              hint={
                <p className="flex items-start gap-2">
                  <LockSimpleIcon className="mt-0.5 size-4 shrink-0" weight="bold" aria-hidden="true" />
                  <span>It&apos;s read in this browser and sent nowhere. Nothing is saved until you choose to, and a receipt number shows only as its letters and last four digits.</span>
                </p>
              }
            />
          </div>{" "}
          {sources.length === 0 || isExample ? (
            <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2">
              <ChoiceBox
                roomy
                label="See an example"
                value={example?.key ?? ""}
                onChange={(key) => {
                  const picked = examples.find((e) => e.key === key);
                  setSources(picked ? [{ name: null, text: picked.text }] : []);
                }}
              >
                <option value="">{"Pick one "}</option>
                {examples.map((e) => (
                  <option key={e.key} value={e.key}>{`${e.label} `}</option>
                ))}
              </ChoiceBox>{" "}
              {isExample ? (
                <button type="button" className="link inline-flex min-h-11 items-center text-base font-semibold" onClick={() => setSources([])}>
                  Clear the example
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>{" "}

      <div aria-live="polite" data-testid="reading" className="mt-6">
        {reading.found.length > 0 ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-foreground pb-3">
              <div>
                <p className="text-base font-semibold">{`${isExample ? "An example: " : ""}${foundLine(reading.found.length, updates)}`}</p>{" "}
                <p className="text-sm text-muted-foreground">Every day and time here is Eastern.</p>
              </div>{" "}
              {canSave || canShare ? (
                <a href={`#${uid}-keep`} className="link inline-flex min-h-11 items-center text-base">
                  Keep it
                </a>
              ) : null}
            </div>{" "}
            <div className="mt-4">
              <AccountFindings found={reading.found} today={today} group={group} />
            </div>{" "}
            {canSave || canShare ? (
              <div id={`${uid}-keep`} className="mt-8 scroll-mt-28 border-2 border-foreground bg-card p-4 sm:p-5">
                <p className="font-heading text-lg font-bold">Keep it</p>{" "}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {canSave ? (
                    <Button type="button" onClick={() => saveToCase(PASTED_SAVE_PATH)}>
                      Save to my case
                    </Button>
                  ) : null}{" "}
                  {canShare ? (
                    <Button type="button" variant={canSave ? "outline" : "default"} onClick={() => setPrefill(timelineFrom(reading.cases))}>
                      Add these to my timeline
                    </Button>
                  ) : null}
                </div>{" "}
                {noRoom ? (
                  <p role="alert" className="mt-3 border-l-4 border-data-warn pl-3 text-base">
                    Your browser is blocking storage for this site, so it can&apos;t carry this to your account. Turn off
                    private browsing, or allow site data, and press Save to my case again.
                  </p>
                ) : null}{" "}
                {canSave ? (
                  <button type="button" onClick={() => saveToCase(PASTED_SIGN_IN_PATH)} className="link mt-2 inline-flex min-h-11 items-center text-base">
                    Have an account? Sign in and save it
                  </button>
                ) : null}{" "}
                {canSave ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {keepWhole(
                      `Save to my case puts ${andWords(saves)} on your own case in a free account. If you have no case there yet, it starts one. You press Save there before anything is kept.`,
                    )}
                  </p>
                ) : null}{" "}
                {canShare ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Add to my timeline fills the form below, with no name and no receipt number, and{" "}
                    <Link href="/green-card-timelines" prefetch={false} className="link">
                      each timeline is checked before it shows
                    </Link>
                    .
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      <section id="picture" aria-labelledby={`${uid}-picture-h`} className="mt-10 scroll-mt-28">
        <h2 id={`${uid}-picture-h`} className={SECTION_TITLE}>
          Your timeline as a picture
        </h2>{" "}
        {pictures.length > 0 ? (
          <>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-soft">
              {pictures.length > 1 ? "All your forms in one picture, then one for each" : "One for each form"}, made in this browser. It shows no receipt number and no name.
            </p>{" "}
            <TimelinePictures cards={pictures} className="mt-5" />
          </>
        ) : (
          <div className="mt-4 grid grid-cols-1 items-center gap-6 sm:grid-cols-[minmax(0,14rem)_1fr] [&>*]:min-w-0">
            <TimelinePictureSvg layout={EXAMPLE_LAYOUT} label={EXAMPLE_ALT} className="block h-auto w-full max-w-[14rem] border-2 border-border" />{" "}
            <p className="max-w-prose text-base leading-relaxed text-soft">
              Paste your updates above, and a picture of each form shows here, ready to save or share: the days in
              process, each update with what its code means, and the longest stretch with no visible movement. It
              never shows your receipt number or your name.
            </p>
          </div>
        )}
      </section>

      {prefill ? (
        <div className="mt-6">
          <ShareTimeline
            sharePath="/green-card-timelines"
            shareLabel="the green card timelines"
            prefill={prefill}
            consent={SAVE_CONSENT}
            picture={false}
          />
        </div>
      ) : null}
    </div>
  );
}
