"use client";

import { shownWorker } from "@convex/lib/caseLabel";
import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { CopyIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SwitchNote, switchLabelId, switchNaming } from "@/components/ui/switch-note";
import { handleOperationError } from "@/lib/errors";
import { KeepWhole } from "@/components/ui/keep-whole";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { SettingsCard } from "./SettingsCard";
import { PagedList } from "@/components/ui/paged-list";

/**
 * A private calendar address per saved case (convex/calendarFeeds.ts): turned on, made new or turned off here, as the
 * Privacy Policy's section 11 says. The address is shown once, when it's made, because anyone holding it reads the
 * case's dates; after that the row says only since when it's been on.
 */
export function CalendarAddressesSection() {
  const cases = useQuery(api.calendarFeeds.listMine, {});
  const todosOpen = useQuery(api.savedFactUses.mine, {})?.some((m) => m.use === "todoReminders") ?? false;
  const profile = useQuery(api.users.currentUserProfile);
  const updateProfile = useMutation(api.users.updateUserProfile);
  const create = useAction(api.calendarFeeds.create);
  const turnOff = useMutation(api.calendarFeeds.turnOff);
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState<{ caseId: string; url: string } | null>(null);

  const make = async (caseId: Id<"cases">) => {
    setBusy(caseId);
    try {
      const got = await create({ caseId });
      if (got.ok) setShown({ caseId, url: got.url });
      else toast.error(got.message);
    } catch {
      toast.error("Couldn’t make the calendar address. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const off = async (caseId: Id<"cases">) => {
    setBusy(caseId);
    try {
      await turnOff({ caseId });
      if (shown?.caseId === caseId) setShown(null);
      toast.success("Calendar address turned off");
    } catch {
      toast.error("Couldn’t turn the calendar address off. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Address copied");
    } catch {
      toast.error("Couldn’t copy. Select and copy the address yourself.");
    }
  };

  return (
    <SettingsCard
      title="Calendar addresses"
      description="A private address a calendar app subscribes to once, so a case's deadlines and appointments stay current in Apple Calendar, Outlook or Google Calendar."
    >
      <p className="text-sm text-muted-foreground">
        Anyone with an address can read that case&apos;s dates, so keep each address to yourself. You&apos;ll see the address once. Make a new
        one any time, and the old one stops working.
      </p>{" "}
      {todosOpen && profile ? (
        <div className="flex min-h-11 items-center justify-between gap-4">
          <div>
            <Label id={switchLabelId("calendar-todos")} htmlFor="calendar-todos" className="text-sm font-medium text-foreground">
              Put my to-dos on calendar addresses
            </Label>{" "}
            <SwitchNote id="calendar-todos">
              Each to-do&apos;s words and day go on the address. On a case that&apos;s private or has a court date, the entry says only &ldquo;Your to-do&rdquo;.
            </SwitchNote>
          </div>{" "}
          <Switch
            id="calendar-todos"
            {...switchNaming("calendar-todos")}
            checked={profile.calendarSyncTodos === true}
            onCheckedChange={(on) => void updateProfile({ calendarSyncTodos: on }).catch((error: unknown) => handleOperationError(error, { userMessage: "Couldn’t save that. Try again." }))}
          />
        </div>
      ) : null}{" "}
      {cases === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your cases…
        </p>
      ) : cases.length === 0 ? (
        <p className="text-sm text-muted-foreground">Save a case first, and the calendar address can be turned on here.</p>
      ) : (
        <PagedList listClassName="divide-y-2 divide-border border-y-2 border-border" items={cases} noun="cases" label="Calendar addresses" render={(c) => {
            // A tab opened before the name came from Convex still names the case by its employer.
            const name = c.name || c.employerName || "Your case";
            const open = shown?.caseId === c.caseId ? shown.url : null;
            const going = busy === c.caseId;
            return (
              <li key={c.caseId} className="space-y-3 py-3">
                {/* An address that's on has two buttons, which go under the name on a phone; "Turn on" fits beside it. */}
                <div className={cn("flex justify-between gap-3 sm:flex-row sm:items-center", c.onSince ? "flex-col" : "items-center")}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground" data-private>{name}</p>{" "}
                    {c.beneficiaryIdentifier ? (
                      <p className="truncate text-sm text-muted-foreground" data-private>{shownWorker(c.beneficiaryIdentifier)}</p>
                    ) : null}{" "}
                    {c.onSince ? (
                      <p className="text-sm text-muted-foreground">
                        {`On since ${new Date(c.onSince).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`}
                      </p>
                    ) : null}
                  </div>{" "}
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      variant="outline"
                      className="min-h-11"
                      onClick={() => void make(c.caseId)}
                      disabled={busy !== null}
                      loading={going}
                      loadingText="Making the address…"
                    >
                      {c.onSince ? "Make a new address" : "Turn on"}
                    </Button>{" "}
                    {c.onSince ? (
                      <Button variant="outline" className="min-h-11" onClick={() => void off(c.caseId)} disabled={busy !== null}>
                        Turn off
                      </Button>
                    ) : null}
                  </div>
                </div>{" "}
                {open ? (
                  <div className="space-y-3 border-2 border-border bg-tint p-4">
                    <label htmlFor={`cal-${c.caseId}`} className="block text-sm font-bold">
                      Calendar address for {name}
                    </label>{" "}
                    <div className="flex flex-col gap-2 sm:flex-row [&>*]:min-w-0">
                      <input
                        id={`cal-${c.caseId}`}
                        readOnly
                        value={open}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 font-mono text-sm"
                      />{" "}
                      <Button variant="outline" className="min-h-11 shrink-0" onClick={() => void copy(open)}>
                        <CopyIcon className="size-4" aria-hidden="true" />
                        Copy
                      </Button>
                    </div>{" "}
                    <p className="text-sm text-muted-foreground">
                      <a className="font-bold underline underline-offset-2" href={open.replace(/^https:/, "webcal:")}>
                        Open in Apple Calendar or Outlook
                      </a>{" "}
                      or{" "}
                      <a
                        className="font-bold underline underline-offset-2"
                        href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(open.replace(/^https:/, "webcal:"))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        add the address to Google Calendar
                      </a>
                      . <KeepWhole>{"This address won't be shown again."}</KeepWhole>
                    </p>
                  </div>
                ) : null}
              </li>
            );
          }} />
      )}
    </SettingsCard>
  );
}
