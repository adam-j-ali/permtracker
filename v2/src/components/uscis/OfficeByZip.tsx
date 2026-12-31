"use client";

/**
 * The reader's USCIS field office, from their ZIP code: the office, the times USCIS posts there for an N-400 and a
 * family-based I-485, a link to each of its pages, and the asylum office. The browser asks the server for the first
 * three digits and reads the last two itself, and analytics reads nothing here.
 */

import { IntentLink } from "@/components/ui/intent-link";
import * as React from "react";

import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { pickZip, PREFIX_DIGITS, ZIP_DIGITS, zipDigits, type ZipAnswer, type ZipFact, type ZipGroup } from "@/lib/zipAnswer";
import { longDate } from "@convex/lib/months";

const LINK = "link flex min-h-11 w-fit items-center font-bold";

/** The group for a prefix; a failed read throws, so it's never taken for "not on the list". */
async function fetchGroup(prefix: string): Promise<ZipGroup> {
  const res = await fetch(`/api/uscis-offices/${prefix}`);
  if (!res.ok) throw new Error(`uscis-offices answered ${res.status}`);
  return (await res.json()) as ZipGroup;
}

type Read = { prefix: string; group: ZipGroup | null };

export function OfficeByZip({ onOffice, className }: {
  /** Told the office's code once the reader's ZIP code names one. */
  onOffice?: (code: string) => void;
  className?: string;
}) {
  const ids = { zip: React.useId(), hint: React.useId() };
  const [zip, setZip] = React.useState("");
  const [read, setRead] = React.useState<Read | null>(null);
  const [tries, setTries] = React.useState(0);
  const prefix = zip.length === ZIP_DIGITS ? zip.slice(0, PREFIX_DIGITS) : null;

  React.useEffect(() => {
    if (!prefix) return;
    let live = true;
    fetchGroup(prefix).then(
      (group) => live && setRead({ prefix, group }),
      () => live && setRead({ prefix, group: null }),
    );
    return () => {
      live = false;
    };
  }, [prefix, tries]);

  // A group read for another prefix is stale while the new one loads.
  const current = read && read.prefix === prefix ? read : null;
  const answer = current?.group ? pickZip(current.group, zip) : null;
  const code = answer?.code;
  React.useEffect(() => {
    if (code) onOffice?.(code);
  }, [code, onOffice]);

  return (
    <div className={cn("max-w-3xl", OWN_CLICK_UNREAD, className)}>
      <Label htmlFor={ids.zip}>Your ZIP code</Label>{" "}
      <Input
        id={ids.zip}
        inputMode="numeric"
        autoComplete="postal-code"
        maxLength={10}
        value={zip}
        onChange={(e) => setZip(zipDigits(e.target.value))}
        aria-describedby={ids.hint}
        className="mt-1.5 max-w-xs"
      />{" "}
      <p id={ids.hint} className="mt-1 text-sm text-muted-foreground">
        Five digits. Only the first three are sent to us.
      </p>{" "}
      <div aria-live="polite">
        {prefix && !current ? <p className="mt-3 text-base text-muted-foreground">Looking it up.</p> : null}
        {current && !current.group ? (
          <p className="mt-3 text-base">
            {"The list couldn't be read just now. "}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => {
                setRead(null);
                setTries((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </p>
        ) : null}
        {current?.group && !answer ? (
          <p className="mt-3 text-base">
            {keepWhole("That ZIP code isn't on USCIS's list. Check it, or use the office your USCIS notice names.")}
          </p>
        ) : null}
        {answer && current?.group ? <Answer answer={answer} group={current.group} /> : null}
      </div>
    </div>
  );
}

function Answer({ answer, group }: { answer: ZipAnswer; group: ZipGroup }) {
  return (
    <div className="mt-4 border-2 border-border bg-card p-4 sm:p-5">
      <p className="text-lg leading-relaxed">
        Your USCIS field office: <b>{answer.office}</b>.
      </p>{" "}
      <ul className="mt-2 space-y-1">
        <Fact fact={answer.n400} name="an N-400" words="N-400 times at this office" />{" "}
        <Fact fact={answer.family} name="a family-based I-485" words="I-485 figures for this office" />{" "}
        <li>
          Asylum office: {answer.asylum.label}.{" "}
          <IntentLink href={answer.asylum.href} className={LINK}>
            Asylum office counts
          </IntentLink>
        </li>
      </ul>{" "}
      <p className="mt-2 text-sm text-muted-foreground">
        {group.postedAsOf ? `Times as USCIS posted them on ${longDate(group.postedAsOf)}. ` : "USCIS's posted times couldn't be read just now. "}
        Offices from{" "}
        <a href={group.source} target="_blank" rel="noopener noreferrer" className="link">
          <KeepWhole>{`USCIS's list of ZIP codes`}</KeepWhole>
        </a>
        {` dated ${longDate(group.asOf)}.`}
      </p>
    </div>
  );
}

function Fact({ fact, name, words }: { fact: ZipFact; name: "an N-400" | "a family-based I-485"; words: string }) {
  if (!fact.time && !fact.href) return null;
  return (
    <li className="text-base">
      {fact.time ? keepWhole(`USCIS posts ${fact.time} for ${name} there.`) : null}{" "}
      {fact.href ? (
        <IntentLink href={fact.href} className={LINK}>
          <KeepWhole>{words}</KeepWhole>
        </IntentLink>
      ) : null}
    </li>
  );
}
