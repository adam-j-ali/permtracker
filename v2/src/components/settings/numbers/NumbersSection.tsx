"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";

import { CaseCapNotice } from "@/components/cases/CaseCapNotice";
import { VisaStatusChip } from "@/components/consular/VisaStatusParts";
import { NumberGroup, NumberRow, NumberStanding } from "@/components/numbers/NumberList";
import { SettingsCard } from "@/components/settings/SettingsCard";
import { Pagination, useListSize } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/hooks/useDebounce";
import { useKeptWhileLoading } from "@/hooks/useKeptWhileLoading";
import { caseHref } from "@/lib/caseLinks";
import { receiptPageHref } from "@/lib/cases/publicLinks";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { FIELD_BOX } from "@/lib/fieldBox";
import { normaliseFlagCaseNumber } from "@/lib/flagCaseNumber";
import { numberPlace, type AccountNumberList, type AccountNumberRow, type NumberStatusesPayload } from "@/lib/numberStatuses";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { api } from "@convex/_generated/api";

import { NumberEmail, NumberPhone } from "./NumberAlerts";
import { RemoveNumber } from "./RemoveNumber";
import { useNumberStatuses } from "./useNumberStatuses";
import { useThisBrowser, type ThisBrowser } from "./useThisBrowser";

const PAGE_SIZES = [10, 25, 50, 100] as const;

/** The rows by the case each is on, in the list's order, then the ones on no case. */
function byCase(rows: readonly AccountNumberRow[]): { key: string; rows: AccountNumberRow[] }[] {
  const groups = new Map<string, AccountNumberRow[]>();
  for (const r of rows) {
    const key = r.caseId ?? "followed";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups].map(([key, held]) => ({ key, rows: held }));
}

/**
 * Every number the account keeps, in one place: what each one is, where it stands and since when, and whether a change
 * reaches the person, with the switch for each alert, the way to its case or its record, and the way to remove it.
 */
export function NumbersSection({ waiting }: { /** The account is someone's own case, not an office's. */ waiting: boolean }) {
  const { isSigningOut } = useAuthContext();
  const [typed, setTyped] = useState("");
  const search = useDebounce(typed.trim());
  const [at, setAt] = useState({ search: "", page: 1 });
  const { size, setSize, options } = useListSize({ options: PAGE_SIZES });
  const browser = useThisBrowser();
  const top = useRef<HTMLDivElement>(null);

  // A new search opens on its first page.
  const page = at.search === search ? at.page : 1;
  const { value: list, refreshing } = useKeptWhileLoading(
    useQuery(api.accountNumbers.list, isSigningOut ? "skip" : { search, page, perPage: size, browser: browser.address?.hash }),
  );
  const read = useNumberStatuses(list, { search, page, perPage: size });

  const resize = (rows: number) => {
    setAt({ search, page: 1 });
    setSize(rows);
  };

  const title = waiting ? "Your numbers" : "Case numbers";
  if (!list) {
    return (
      <SettingsCard title={title}>
        <Skeleton className="h-48 w-full" />
      </SettingsCard>
    );
  }
  const groups = byCase(list.rows);
  const named = groups.length > 1 || groups.some((g) => g.rows[0]?.caseName);
  return (
    <SettingsCard title={title} picture="folder" description={waiting ? "Every case and receipt number on your account, and how you hear when one changes." : "Every case and receipt number on your cases, and how you hear when one changes."}>
      {list.held > Math.min(...PAGE_SIZES) ? (
        <label className="block max-w-md text-base font-semibold">
          {waiting ? "Find a number" : "Find a number, a person or an employer"}
          <span className="relative mt-1 block">
            <MagnifyingGlassIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" maxLength={80} className={cn(FIELD_BOX, "w-full pl-10 font-normal")} data-private />
          </span>
        </label>
      ) : null}{" "}
      <div ref={top} tabIndex={-1} aria-label={title} role="group" aria-busy={refreshing} className={cn("scroll-mt-24 space-y-5 outline-none", refreshing && "opacity-70")}>
        {list.rows.length === 0 ? (
          <p className="bg-tint p-5 text-base leading-relaxed" role="status">
            {search
              ? "No number, person or employer matches that."
              : waiting
                ? "Nothing here yet. Add your case number or the receipt number on a USCIS notice, and it shows here with where it stands."
                : "Nothing here yet. A case number or receipt saved on a case shows here with where it stands."}
          </p>
        ) : (
          groups.map((g) => (
            <NumberGroup
              key={g.key}
              name={named ? (g.rows[0]!.caseId ? g.rows[0]!.caseName : "Followed by email") : null}
              isPrivate={g.rows[0]!.caseId !== null}
              headingAs="h3"
              of={!named ? "all" : g.rows[0]!.caseId ? "case" : "followed"}
            >
              {g.rows.map((row) => (
                <SettingsNumberRow key={row.key} row={row} list={list} read={read} browser={browser} onRemoved={() => top.current?.focus()} />
              ))}
            </NumberGroup>
          ))
        )}
      </div>{" "}
      <Pagination
        page={list.page}
        pageCount={Math.ceil(list.found / size)}
        onPage={(next) => setAt({ search, page: next })}
        total={list.found}
        perPage={size}
        noun="numbers"
        label={`Pages of ${title.toLowerCase()}`}
        scrollTo={top}
        per={{ per: size, setPer: resize, options }}
      />{" "}
      <CaseCapNotice truncated={list.truncated} />{" "}
      {browser.place === "home-screen" ? (
        <p className="text-base">
          To be notified on this iPhone or iPad, add PERM Tracker to its home screen first.{" "}
          <Link href="/app#iphone" className="link inline-flex min-h-11 items-center font-semibold">
            Each step, with pictures
          </Link>
        </p>
      ) : null}{" "}
      <Link href="/cases/new" className="link inline-flex min-h-11 items-center gap-2 text-base font-semibold">
        <PlusIcon aria-hidden="true" weight="bold" className="size-4" /> Add a case number
      </Link>
    </SettingsCard>
  );
}

function SettingsNumberRow({ row, list, read, browser, onRemoved }: { row: AccountNumberRow; list: AccountNumberList; read: NumberStatusesPayload | "loading" | "failed"; browser: ThisBrowser; onRemoved: () => void }) {
  const record = row.kind === "receipt" ? receiptPageHref(row.number) : row.kind === "case" && normaliseFlagCaseNumber(row.number) ? caseHref(row.number) : null;
  return (
    <NumberRow form={row.form} number={row.number} standing={<Standing row={row} read={read} />} alert={row.email} phone={row.phone === true} open={list.held === 1}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <NumberEmail row={row} list={list} /> <NumberPhone row={row} browser={browser} />
      </div>{" "}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {row.caseId ? (
          <Link href={`/cases/${row.caseId}`} className="link inline-flex min-h-11 items-center text-base font-semibold">
            Open its case
            <span className="sr-only" data-private>{`: ${row.form} ${row.number}`}</span>
          </Link>
        ) : null}{" "}
        {record ? (
          <Link href={record} className="link inline-flex min-h-11 items-center text-base font-semibold">
            Look it up
            <span className="sr-only" data-private>{`: ${row.form} ${row.number}`}</span>
          </Link>
        ) : null}{" "}
        <RemoveNumber row={row} browser={browser} onRemoved={onRemoved} />
      </div>
    </NumberRow>
  );
}

function Standing({ row, read }: { row: AccountNumberRow; read: NumberStatusesPayload | "loading" | "failed" }) {
  if (row.kind === "visa") {
    return row.visa ? (
      <VisaStatusChip status={row.visa.status} changedOn={row.visa.changedOn} checkedOn={row.visa.checkedOn} today={readerToday()} className="text-sm" />
    ) : (
      <span className="text-base">State shows its status only to you. Look on State&rsquo;s page, then save what it says on the case</span>
    );
  }
  const { status, grp, since, unread } = numberPlace(row, read);
  return <NumberStanding kind={row.kind} status={status} grp={grp} since={since} unread={unread} />;
}
