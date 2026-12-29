"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { readPastedTrips, type DayOrder, type PastedTrips } from "@/lib/forms/pastedTrips";
import type { Trip } from "@/lib/perm";

const ORDERS = [
  { value: "month-first", label: "Month first: 3/4 is March 4" },
  { value: "day-first", label: "Day first: 3/4 is April 3" },
] as const satisfies readonly { value: DayOrder; label: string }[];

/** A list of trips pasted as text, read here and added to the rows. */
export function PasteTrips({ onTrips }: { onTrips: (trips: Trip[]) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [order, setOrder] = useState<DayOrder | null>(null);
  const [read, setRead] = useState<PastedTrips | null>(null);

  const add = (chosen: DayOrder | null) => {
    const r = readPastedTrips(text, chosen);
    setRead(r);
    if (r.trips.length > 0) {
      onTrips(r.trips);
      setText("");
    }
  };

  return (
    <details className="mt-4 border-2 border-border p-3">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Paste a list of trips</summary>
      <Label htmlFor={id} className="mt-2 block">
        One trip a line, the day you left and the day you came back
      </Label>{" "}
      <Textarea
        id={id}
        rows={6}
        maxLength={20_000}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setRead(null);
        }}
        placeholder={"2025-03-01 2025-03-15\n2025-07-02 2025-08-20"}
        className="mt-1.5 font-mono"
      />{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        <KeepWhole>{"Lines copied from CBP's travel history, one date with Arrival or Departure, are paired up for you."}</KeepWhole>
      </p>{" "}
      {read?.needsOrder ? (
        <ChoiceRow<DayOrder | "">
          label="Which comes first in your dates?"
          className="mt-3"
          options={ORDERS}
          value={order ?? ""}
          onChange={(o) => {
            if (!o) return;
            setOrder(o);
            add(o);
          }}
        />
      ) : null}{" "}
      <Button type="button" variant="outline" className="mt-3" disabled={!text.trim()} onClick={() => add(order)}>
        Add these trips
      </Button>{" "}
      <div aria-live="polite">
        {read && !read.needsOrder ? (
          <p className="mt-2 text-sm">
            <KeepWhole>{`${read.trips.length} ${read.trips.length === 1 ? "trip" : "trips"} added.`}</KeepWhole>
          </p>
        ) : null}{" "}
        {read && read.unread.length > 0 ? (
          <ul className="mt-2 space-y-1 text-sm">
            {read.unread.map((u, i) => (
              <li key={i} className="border-2 border-border bg-soft-wait p-2">
                <span className="font-mono break-all">{u.line}</span>{" "}
                <span>{u.why}.</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
