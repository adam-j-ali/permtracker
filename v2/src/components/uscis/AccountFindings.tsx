"use client";

import { useId } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { EnvelopeSimpleIcon, WarningIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import { AccountAnswers } from "@/components/uscis/AccountAnswers";
import { AccountEstimate } from "@/components/uscis/AccountEstimate";
import { AccountSteps } from "@/components/uscis/AccountSteps";
import { linkedLines } from "@/lib/uscis/accountAsks";
import { accountSteps } from "@/lib/uscis/accountReader";
import type { GroupFigures } from "@/lib/uscis/accountWait";
import type { PastedCase, PastedLetter, PastedRequest } from "@/lib/uscis/pastedInput";
import { crowdedDayLine } from "@/lib/uscisCrowdedDays";
import { officeByCode, officeHref, theOffice } from "@/lib/uscisOffices";
import { longDate, shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

/**
 * What a USCIS account says about each case, as every door that reads a paste shows it: what the person has to do and
 * whether the wait is normal, then where the case is, how long it's been in, when USCIS last touched it, anything it's waiting for, USCIS's own estimate, then each update with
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
  const crowded = crowdedDayLine(c.form, c.touched?.on);
  const inDays = c.read?.receivedOn ? daysBetween(c.read.receivedOn, today) : null;
  if (!name && !c.read?.receivedOn && !c.touched && !c.read?.status) return null;
  return (
    <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
      {c.read?.status ? <Fact label="Status">{keepWhole(c.read.status)}</Fact> : null}{" "}
      {name ? (
        <Fact label="Your case is at">
          {href ? (
            <IntentLink href={href} prefetch={false} className="link">
              {name}
            </IntentLink>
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
          {shortDate(c.touched.on)}{" "}
          {crowded ? <span className="block text-sm font-normal text-soft">{keepWhole(crowded)}</span> : null}{" "}
          {c.touched.silent ? (
            <span className="block text-sm font-normal text-soft">
              Newer than its last update below:{" "}
              <IntentLink href="/guides/uscis-silent-updates" prefetch={false} className="link">
                a silent update
              </IntentLink>
              . Something changed, and USCIS doesn&apos;t say what.
            </span>
          ) : null}
        </Fact>
      ) : null}
    </dl>
  );
}

/** The first answer already says a single open request: what's left to say is one that was answered, or several open. */
const besideTheAnswer = (requests: readonly PastedRequest[]): readonly PastedRequest[] =>
  requests.filter((r) => !r.answered).length > 1 ? requests : requests.filter((r) => r.answered);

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

/** `group`: what we hold on everyone who filed the same month, for the page that has it; the case's own dialog doesn't. */
export function AccountFindings({ found, today, group = null }: { found: readonly PastedCase[]; today: string; group?: GroupFigures | null }) {
  const uid = useId();
  const links = linkedLines(found, today);
  return (
    <>
      {links.length > 0 ? (
        <section className="border-2 border-foreground bg-card p-4" aria-labelledby={`${uid}-links`}>
          <h3 id={`${uid}-links`} className="font-heading text-lg font-bold">Which case waits on which</h3>{" "}
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-base">
            {links.map((line) => (
              <li key={line}>{keepWhole(line)} </li>
            ))}
          </ul>
        </section>
      ) : null}{" "}
      {found.map((c, i) => {
        const updates = c.read?.updates ?? [];
        return (
          <section key={`${c.receipt ?? "case"}-${i}`} className="mt-6 first:mt-0" aria-labelledby={`${uid}-case-${i}`} data-private>
            <h3 id={`${uid}-case-${i}`} className="font-heading text-xl font-bold">
              {keepWhole(caseName(c))}
            </h3>{" "}
            <AccountAnswers c={c} today={today} group={group} />{" "}
            <Facts c={c} today={today} />{" "}
            <Requests requests={besideTheAnswer(c.requests)} today={today} />{" "}
            {c.estimate ? <AccountEstimate estimate={c.estimate} today={today} /> : null}{" "}
            {c.read && updates.length > 0 ? <AccountSteps steps={accountSteps(c.read, c.touched?.silent ? c.touched.on : null, c.touched?.at)} name={caseName(c)} form={c.form} /> : null}{" "}
            <Letters letters={c.letters} id={`${uid}-letters-${i}`} />
          </section>
        );
      })}
    </>
  );
}
