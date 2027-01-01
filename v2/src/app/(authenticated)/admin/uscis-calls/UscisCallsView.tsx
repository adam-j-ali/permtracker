"use client";

import { useState } from "react";
import { ArrowLeftIcon, ArrowsClockwiseIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { PagedTable } from "@/components/ui/paged-table";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { EASTERN_TIMEZONE } from "@/lib/time";
import { toast } from "@/lib/toast";
import type { CallSource, UscisCall } from "@/lib/uscis/callLog";

const WHEN = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN_TIMEZONE,
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
  timeZoneName: "short",
});

const SOURCE: Record<CallSource, string> = {
  lookup: "Your lookup",
  check: "Receipt check",
  server: "Daily test",
};

function HeaderList({ headers }: { headers: Record<string, string> }) {
  const entries = Object.entries(headers);
  if (entries.length === 0) return <>None</>;
  return (
    <ul>
      {entries.map(([name, value]) => (
        <li key={name}>
          {name}: {value}{" "}
        </li>
      ))}
    </ul>
  );
}

/** `calls` is null when the list couldn't be read. `on`: whether this browser's lookup goes to the test system. */
export function UscisCallsView({ calls, on }: { calls: UscisCall[] | null; on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function point(next: boolean) {
    setBusy(true);
    try {
      const res = await fetch("/api/uscis-sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: next }),
      });
      if (!res.ok) throw new Error(String(res.status));
      router.refresh();
    } catch {
      toast.error("That didn't change. Reload the page and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">
      <Link href="/admin" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        Admin dashboard
      </Link>
      <header>
        <h1 className={APP_PAGE_TITLE}>USCIS calls</h1>{" "}
        <p className="mt-2 max-w-prose text-base">
          {on
            ? "Your receipt lookup is on USCIS's test system in this browser, for up to two hours."
            : "Your receipt lookup is the public one. Switch the lookup to USCIS's test system for this browser only."}
        </p>
      </header>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => point(!on)} disabled={busy} variant={on ? "outline" : "default"}>
          {on ? "Switch back" : "Use the test system"}
        </Button>{" "}
        {on ? (
          <Button asChild>
            <Link href="/uscis-case-status">Open the lookup</Link>
          </Button>
        ) : null}{" "}
        <Button variant="outline" onClick={() => router.refresh()}>
          <ArrowsClockwiseIcon className="size-4" aria-hidden /> Refresh
        </Button>
      </div>
      {calls === null ? (
        <p role="alert" className="text-base">The list couldn&apos;t be read just now. Refresh to try again.</p>
      ) : calls.length === 0 ? (
        <p className="text-base">The calls appear here once you look up a test number.</p>
      ) : (
        <PagedTable
          label="Calls to USCIS's test system, newest first"
          noun="calls"
          tableClassName="w-full text-sm"
          head={
            <thead className="border-b-2 border-border bg-muted/40 text-left text-sm font-bold">
              <tr>
                <th scope="col" className="px-3 py-2">Time{" "}</th>
                <th scope="col" className="px-3 py-2">Asked by{" "}</th>
                <th scope="col" className="px-3 py-2">Request{" "}</th>
                <th scope="col" className="px-3 py-2">Status{" "}</th>
                <th scope="col" className="px-3 py-2">Headers sent{" "}</th>
                <th scope="col" className="px-3 py-2">Headers received{" "}</th>
              </tr>
            </thead>
          }
          rows={calls.map((c, i) => (
            <tr key={`${c.at}-${i}`} className="border-b border-border align-top">
              <td className="whitespace-nowrap px-3 py-2">{WHEN.format(new Date(c.at))}{" "}</td>
              <td className="whitespace-nowrap px-3 py-2">{SOURCE[c.source]}{" "}</td>
              <td className="px-3 py-2 font-mono">{c.method} {c.host}{c.path}{" "}</td>
              <td className="whitespace-nowrap px-3 py-2">{c.status ?? "No answer"}, {c.ms} ms{" "}</td>
              <td className="px-3 py-2 font-mono"><HeaderList headers={c.sent} />{" "}</td>
              <td className="px-3 py-2 font-mono"><HeaderList headers={c.received} />{" "}</td>
            </tr>
          ))}
        />
      )}
    </div>
  );
}
