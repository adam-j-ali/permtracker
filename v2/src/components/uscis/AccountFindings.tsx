"use client";

import { useId } from "react";
import Link from "next/link";
import { EnvelopeSimpleIcon, WarningIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import { AccountCodeReading } from "@/components/uscis/AccountCodeReading";
import { AccountEstimate } from "@/components/uscis/AccountEstimate";
import { AccountSteps } from "@/components/uscis/AccountSteps";
import { NOT_LISTED, accountCode } from "@/lib/uscis/accountCodes";
import { accountSteps } from "@/lib/uscis/accountReader";
import type { PastedCase, PastedLetter, PastedRequest } from "@/lib/uscis/pastedInput";
import { officeByCode, officeHref, theOffice } from "@/lib/uscisOffices";
import { longDate, shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

/**
 * What a USCIS account says about each case, as every door that reads a paste shows it: where the case is, how long
 * it's been in, when USCIS last touched it, anything it's waiting for, USCIS's own estimate, then each update with
 * what its code means, and the letters. One case a card, the answers before the details.
 */

function caseName(c: PastedCase): string {
  const center = c.read?.center ? officeByCode(c.read.center)?.name : null;
  return [[c.form ?? "A case", c.receipt ? `receipt ${c.receipt}` : null].filter(Boolean).join(", "), center ? `taken in at the ${center}` : null].filter(Boolean).join(", ");
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-2 border-border bg-card px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label} </dt>{" "}
      <dd className="m-0 mt-0.5 text-base font-semibold">{children} </dd>
    </div>
  );
}

function Facts({ c, today }: { c: PastedCase; today: string }) {
  const place = c.office ? officeByCode(c.office) : null;
  const href = c.office ? officeHref(c.office) : null;
  const name = c.office ? (place ? theOffice(place) : c.office) : null;
  const inDays = c.read?.receivedOn ? daysBetween(c.read.receivedOn, today) : null;
  if (!name && !c.read?.receivedOn && !c.touched && !c.read?.status) return null;
  return (
    <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
      {c.read?.status ? <Fact label="Status">{keepWhole(c.read.status)}</Fact> : null}{" "}
      {name ? (
        <Fact label="Your case is at">
          {href ? (
            <Link href={href} className="link">
              {name}
            </Link>
          ) : (
            name
          )}
        </Fact>
      ) : null}{" "}
      {c.read?.receivedOn ? (
        <Fact label="Received by USCIS">
          {shortDate(c.read.receivedOn)}
          {inDays !== null && inDays > 0 ? <span className="font-normal text-soft">, {inDays.toLocaleString("en-US")} {inDays === 1 ? "day" : "days"} ago</span> : null}
        </Fact>
      ) : null}{" "}
      {c.touched ? (
        <Fact label="Last touched by USCIS">
          {shortDate(c.touched.on)}
          {c.touched.silent ? (
            <span className="block text-sm font-normal text-soft">
              Newer than its last update below:{" "}
              <Link href="/guides/uscis-silent-updates" className="link">
                a silent update
              </Link>
              . Something changed, and USCIS doesn&apos;t say what.
            </span>
          ) : null}
        </Fact>
      ) : null}
    </dl>
  );
}

function Requests({ requests, today }: { requests: readonly PastedRequest[]; today: string }) {
  return (
    <>
      {requests.map((r) => (
        <p key={`${r.dueOn}|${r.answered}`} className="mt-4 flex items-start gap-2 border-l-4 border-data-warn bg-tint px-4 py-3 text-base">
          <WarningIcon className="mt-1 size-4 shrink-0" weight="bold" aria-hidden="true" />
          <span>
            {r.answered
              ? "USCIS asked for more evidence on this case, and its account shows an answer came in."
              : `USCIS asked for more evidence on this case, and its account shows no answer yet. ${
                  r.dueOn ? `The account gives ${longDate(r.dueOn)} for it${r.dueOn < today ? ", which has passed" : ""}. ` : ""
                }Go by the date on the letter itself.`}
          </span>
        </p>
      ))}
    </>
  );
}

function Letters({ letters, id }: { letters: readonly PastedLetter[]; id: string }) {
  if (letters.length === 0) return null;
  return (
    <section className="mt-5" aria-labelledby={id}>
      <h4 id={id} className="flex items-center gap-2 text-base font-bold">
        <EnvelopeSimpleIcon className="size-5 shrink-0" weight="bold" aria-hidden="true" />
        Letters USCIS made for it
      </h4>{" "}
      <ul className="mt-2 border-t-2 border-border">
        {letters.map((l) => (
          <li key={`${l.on}|${l.title}`} className="grid grid-cols-1 gap-x-4 gap-y-0.5 border-b border-border/60 py-2.5 sm:grid-cols-[11rem_1fr] [&>*]:min-w-0">
            <span className="tabular-nums">{longDate(l.on)} </span>{" "}
            <span className="font-semibold">
              {keepWhole(l.title)}
              {l.appointmentOn ? <span className="block font-normal text-soft">The appointment is {longDate(l.appointmentOn)}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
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
              {info ? <AccountCodeReading info={info} /> : <p className="m-0">It isn&apos;t in USCIS&apos;s lists or in the updates people have shared with us so far.</p>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function AccountFindings({ found, today }: { found: readonly PastedCase[]; today: string }) {
  const uid = useId();
  return (
    <>
      {found.map((c, i) => {
        const updates = c.read?.updates ?? [];
        return (
          <section key={`${c.receipt ?? "case"}-${i}`} className="mt-6 first:mt-0" aria-labelledby={`${uid}-case-${i}`} data-private>
            <h3 id={`${uid}-case-${i}`} className="font-heading text-xl font-bold">
              {keepWhole(caseName(c))}
            </h3>{" "}
            <Facts c={c} today={today} />{" "}
            <Requests requests={c.requests} today={today} />{" "}
            {c.estimate ? <AccountEstimate estimate={c.estimate} today={today} /> : null}{" "}
            {c.read && updates.length > 0 ? <AccountSteps steps={accountSteps(c.read, c.touched?.silent ? c.touched.on : null)} name={caseName(c)} /> : null}{" "}
            <CodeReadings codes={updates.map((u) => u.code)} />{" "}
            <Letters letters={c.letters} id={`${uid}-letters-${i}`} />
          </section>
        );
      })}
    </>
  );
}
