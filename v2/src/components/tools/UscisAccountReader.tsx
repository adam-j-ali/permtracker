"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { LockSimpleIcon, MapPinIcon } from "@phosphor-icons/react";

import { ShareTimeline } from "@/components/community/ShareTimeline";
import { TimelinePictureSvg } from "@/components/tools/TimelinePictureSvg";
import { TimelinePictures } from "@/components/tools/TimelinePictures";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { TimelineInput } from "@/lib/communityTimeline";
import { NOT_LISTED, NO_CODE, accountCode } from "@/lib/uscis/accountCodes";
import { accountRoad, readAccount, timelineFrom, type ReadCase } from "@/lib/uscis/accountReader";
import { PASTED_SAVE_PATH, carryPasted } from "@/lib/uscis/pastedCarry";
import { PASTE_OFFICE_SAVE, pastedOffices, pastedSaves, type PastedOffice } from "@/lib/uscis/pastedOffice";
import { AccountCodeReading } from "@/components/uscis/AccountCodeReading";
import { keepWhole } from "@/components/ui/keep-whole";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { longDate } from "@convex/lib/months";
import { officeByCode, officeHref, theOffice } from "@/lib/uscisOffices";
import { easternDay } from "@/lib/time";
import { exampleCard, pictureAlt, picturesFromAccount } from "@/lib/timelinePicture";
import { layoutPicture } from "@/lib/timelinePictureLayout";

/**
 * Paste what your own USCIS account shows; see each update by date with what its code is known to mean, share it as a
 * picture per form, and add them to your timeline if you want to.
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
 * A pasted receipt detail (the request named receipt_info) shows the office holding the case, read through the
 * extension's own allowlist (src/lib/uscis/pastedOffice.ts). Save to my case carries that office only while
 * PASTE_OFFICE_SAVE is on.
 */

/** The yes the form asks before it saves the updates, and its line on what's kept and how to delete it. */
const SAVE_CONSENT = {
  label: "Save the updates from my USCIS account with my timeline",
  note:
    "We keep only each update's day, form and code, with your I-485's service center and the day USCIS received it. " +
    "We never keep your name, A-Number, date of birth, address or receipt number. Once we've checked your timeline, it " +
    "counts toward the anonymous figures, and we never sell it. After you save, Remove my timeline deletes it at any time.",
} as const;
const EXAMPLE = exampleCard();
const EXAMPLE_LAYOUT = layoutPicture(EXAMPLE);
const EXAMPLE_ALT = pictureAlt(EXAMPLE);

function caseName(c: ReadCase): string {
  const parts = [c.formLabel ?? "A case", c.receipt ? `receipt ${c.receipt}` : null];
  const center = c.center ? officeByCode(c.center)?.name : null;
  return [parts.filter(Boolean).join(", "), center ? `taken in at the ${center}` : null].filter(Boolean).join(", ");
}

/**
 * The office each pasted receipt detail names, linked to its own page, and Save to my case when the paste is receipt
 * details alone and saving the office is on (`onSave`); a paste with updates has its own Save beside them.
 */
function OfficesFound({ offices, uid, onSave }: { offices: readonly PastedOffice[]; uid: string; onSave: (() => void) | null }) {
  return (
    <>
      {offices.map((o, i) => {
        const place = officeByCode(o.office);
        const href = officeHref(o.office);
        const name = place ? theOffice(place) : o.office;
        return (
          <section key={o.receipt} className="mt-5 border-2 border-border bg-card p-4" aria-labelledby={`${uid}-office-${i}`}>
            <h3 id={`${uid}-office-${i}`} className="flex items-start gap-2 font-heading text-lg font-bold">
              <MapPinIcon className="mt-1 size-5 shrink-0" weight="bold" aria-hidden="true" />
              <span>
                Your case is at{" "}
                {href ? (
                  <Link href={href} className="link">
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </span>
            </h3>{" "}
            <p className="mt-1 text-sm text-muted-foreground">{keepWhole(`${o.form ?? "A case"}, receipt ${o.masked}`)}</p>{" "}
          </section>
        );
      })}
      {onSave ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={onSave}>
            Save to my case
          </Button>{" "}
          <p className="text-sm text-muted-foreground">
            {keepWhole(
              "It fills in the field office on your own I-485 that holds this receipt, unless you've entered one. You sign in first if you need to, and nothing is saved until you press Save there.",
            )}
          </p>
        </div>
      ) : null}
    </>
  );
}

/**
 * Each distinct code on a case, its full reading once: where its meaning comes from, the meaning, what to do, any
 * caution. A code we don't have yet says so, once.
 */
function CodeReadings({ codes }: { codes: readonly (string | null)[] }) {
  const distinct = [...new Set(codes)].filter((c): c is string => c !== null);
  if (distinct.length === 0) return null;
  return (
    <dl className="mt-4 grid grid-cols-1 gap-3 text-base leading-relaxed [&>*]:min-w-0">
      {distinct.map((code) => {
        const info = accountCode(code);
        return (
          <div key={code} className="border-l-4 border-data-info-ink bg-tint px-4 py-3">
            <dt>
              <span className="font-mono font-bold">{code}</span>{" "}
              <span className="font-semibold">{keepWhole(info ? info.short : NOT_LISTED)}</span>{" "}
            </dt>{" "}
            <dd className="m-0 mt-1">
              {info ? (
                <AccountCodeReading info={info} />
              ) : (
                <p className="m-0">It isn&apos;t in USCIS&apos;s lists or in the updates people have shared with us so far.</p>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function UscisAccountReader() {
  const uid = useId();
  const [text, setText] = useState("");
  const [prefill, setPrefill] = useState<TimelineInput | null>(null);
  const reading = useMemo(() => readAccount(text), [text]);
  const total = reading.cases.reduce((n, c) => n + c.updates.length, 0);
  // A picture per form, made in this tab from the reading: never the receipt number, never anything sent.
  const pictures = useMemo(() => picturesFromAccount(reading.cases, easternDay()), [reading]);
  // The receipts a save to the person's own case can carry: only those the paste names whole (its JSON).
  const ownReads = useMemo(() => pastedSaves(text), [text]);
  // The office a pasted receipt detail names. A paste of receipt details alone shows its office, not an empty list.
  const offices = useMemo(() => pastedOffices(text), [text]);
  const showUpdates = total > 0 || offices.length === 0;
  const officeSave = PASTE_OFFICE_SAVE && ownReads.some((r) => r.office && r.form === "I-485");
  const saveToCase = () => {
    if (carryPasted(ownReads)) window.location.assign(PASTED_SAVE_PATH);
  };

  return (
    <div className="ph-no-capture" data-ph-no-capture>
      <Label htmlFor={`${uid}-paste`} className="text-base font-semibold">
        Paste what your USCIS account shows
      </Label>{" "}
      <textarea
        id={`${uid}-paste`}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setPrefill(null);
        }}
        rows={8}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={`${uid}-paste-hint`}
        className="ph-no-capture mt-2 block w-full min-w-0 border-2 border-input bg-card p-3 font-mono text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        placeholder={"I-485  FTA0  06/01/2026\nI-485  IAF   03/04/2026"}
      />{" "}
      <p id={`${uid}-paste-hint`} className="mt-2 flex items-start gap-2 text-sm text-muted-foreground">
        <LockSimpleIcon className="mt-0.5 size-4 shrink-0" weight="bold" aria-hidden="true" />
        <span>
          It stays in this browser. This page never signs in to USCIS, and nothing is sent unless you choose to save the
          updates to your timeline. A receipt number shows only as its letters and last four digits.
        </span>
      </p>{" "}

      <div aria-live="polite" data-testid="reading" className="mt-6">
        {text.trim() === "" ? null : reading.kind === "none" && offices.length === 0 ? (
          <p className="text-base">
            No updates found in that. Paste the case data your browser received from your USCIS account, or lines that each
            hold a date and a code.
          </p>
        ) : !showUpdates ? (
          <OfficesFound offices={offices} uid={uid} onSave={officeSave ? saveToCase : null} />
        ) : (
          <>
            {offices.length > 0 ? <OfficesFound offices={offices} uid={uid} onSave={null} /> : null}
            <p className="text-base font-semibold">
              {total} {total === 1 ? "update" : "updates"} on {reading.cases.length} {reading.cases.length === 1 ? "case" : "cases"}
            </p>{" "}
            {reading.cases.map((c, i) => (
              <section key={`${c.receipt ?? c.formLabel ?? "case"}-${i}`} className="mt-5" aria-labelledby={`${uid}-case-${i}`}>
                <h3 id={`${uid}-case-${i}`} className="font-heading text-lg font-bold">
                  {caseName(c)}
                </h3>{" "}
                {c.receivedOn ? <p className="text-sm text-muted-foreground">Received {longDate(c.receivedOn)} </p> : null}
                {/* The road the receipt lookup draws (plan N27 E.5): the person's own steps, marked as theirs, in this tab only. */}
                {c.updates.length > 1 ? (
                  <ReceiptRoad road={accountRoad(c)} form={c.formLabel} source="account" steps={null} title="Your steps, from your account" headingAs="h4" />
                ) : null}
                {/* One line an update: the day, the code and a few words. Each code's full reading follows once. */}
                <ol className="mt-3 border-t-2 border-border" aria-label={`Updates on ${caseName(c)}, by date`}>
                  {c.updates.map((u) => {
                    const info = accountCode(u.code);
                    return (
                      <li
                        key={`${u.on}-${u.code}`}
                        className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 border-b border-border/60 py-2.5 sm:grid-cols-[11rem_5rem_1fr] [&>*]:min-w-0"
                      >
                        <span className="tabular-nums">{longDate(u.on)} </span>{" "}
                        <span className="font-mono font-bold">{u.code ?? "No code"} </span>{" "}
                        <span className="col-span-2 text-sm text-muted-foreground sm:col-span-1 sm:text-base sm:text-foreground">
                          {keepWhole(info ? info.short : u.code ? NOT_LISTED : NO_CODE)}{" "}
                        </span>
                      </li>
                    );
                  })}
                </ol>{" "}
                <CodeReadings codes={c.updates.map((u) => u.code)} />
              </section>
            ))}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button type="button" onClick={() => setPrefill(timelineFrom(reading.cases))}>
                Add these to my timeline
              </Button>{" "}
              {ownReads.length > 0 ? (
                <Button type="button" variant="outline" onClick={saveToCase}>
                  Save to my case
                </Button>
              ) : null}{" "}
              <p className="text-sm text-muted-foreground">
                It fills the form below and sends nothing. Your updates are saved only if you tick the box there and press
                Save, and{" "}
                <Link href="/green-card-timelines" className="link">
                  each timeline is checked before it shows
                </Link>
                .
              </p>
            </div>
          </>
        )}
      </div>

      <section id="picture" aria-labelledby={`${uid}-picture-h`} className="mt-10 scroll-mt-28">
        <h2 id={`${uid}-picture-h`} className="font-heading text-2xl font-bold">
          Your timeline as a picture
        </h2>{" "}
        {pictures.length > 0 ? (
          <>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-soft">
              One for each form, made in this browser. It shows no receipt number and no name.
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
