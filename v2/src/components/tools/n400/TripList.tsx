"use client";

import { PrinterIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { usePrintSheet } from "@/components/ui/print-sheet";
import { longDate } from "@convex/lib/months";

import { formDay, type TripRow } from "./trips";

const HEAD = ["Date you left the US", "Date you came back", "Countries you traveled to"];

/** The trips laid out as the N-400's time outside the US part asks for them, to copy or print. */
export function TripList({ trips, filingOn }: { trips: readonly TripRow[]; filingOn: string }) {
  const rows = trips.map((t) => [formDay(t.left), formDay(t.returned), t.countries.trim()]);
  const text = [HEAD, ...rows].map((r) => r.join("\t")).join("\n");
  const { print, sheet } = usePrintSheet(() => (
    <>
      <h1 className="text-xl font-bold">Time outside the United States</h1>{" "}
      <p>
        <KeepWhole>{`Form N-400, Part 10 of the 01/30/26 edition (Part 8 of 01/20/25). Trips counted for filing on ${longDate(filingOn)}.`}</KeepWhole>
      </p>
      <table>
        <thead>
          <tr>
            {HEAD.map((h) => (
              <th key={h} scope="col" className="border border-black p-2 text-left">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="border border-black p-2">{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  ));
  return (
    <div className="mt-6 border-t-2 border-border pt-4">
      <h3 className="font-heading text-lg font-bold">Your list for the form</h3>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        <KeepWhole>
          {"Newest first, as Part 10 of the 01/30/26 edition asks (Part 8 of the 01/20/25 one). Trips of 24 hours or less stay off it. Attach the evidence the instructions ask for on any trip over six months."}
        </KeepWhole>
      </p>{" "}
      <div className="mt-3 flex flex-wrap gap-2">
        <CopyButton text={text} label="Copy my list" />{" "}
        <Button type="button" variant="outline" onClick={print}>
          <PrinterIcon size={16} weight="bold" aria-hidden="true" /> Print my list
        </Button>
      </div>
      {sheet}
    </div>
  );
}
