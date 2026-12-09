"use client";

import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { CaretRightIcon, PlusIcon, SignpostIcon } from "@phosphor-icons/react";

import { QueueBar } from "@/components/cases/detail/QueueBar";
import { CaseRoadView } from "@/components/cases/detail/CaseRoadView";
import { Badge } from "@/components/ui/badge";
import { ReceiptStatusBadge } from "@/components/receipts/ReceiptParts";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { ReceiptRoad } from "@/components/uscis/ReceiptRoad";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatShareOf } from "@/lib/format";
import { channelWords, nextLine, openingLine, type GreenCardHomeData, type HomeNumber, type HomePlace } from "@/lib/greenCard/home";
import { KIND_LABELS } from "@/lib/caseStepEstimates";
import { receiptRoad, type StepTimesDoc } from "@/lib/uscisSteps";

/**
 * "Your green card": the home for a person waiting on their own case. The road leads, large, with the person's step lit
 * and the next one's window under it; then their numbers, each answering in one line with the rest folded; then, beside
 * it on a wide screen, what's next, the cases like theirs and what they follow. It draws only what it's given
 * (src/lib/greenCard/home.ts), so sample people and real accounts look the same. A new account holding only the
 * sample case gets the sample's road, marked Sample, and each part still empty says how to fill it; the parts the
 * waiting side's tour points at carry `data-tour` (src/lib/onboarding/constants.ts).
 */
export function YourGreenCard({
  data,
  steps = null,
  headingAs = "h1",
  onTour,
}: {
  data: GreenCardHomeData;
  steps?: StepTimesDoc | null;
  /** "h2" inside a page that has its own h1 (the dashboard): every heading below it steps down one. */
  headingAs?: "h1" | "h2";
  /** Starts the waiting side's tour of this home: offered on a sample home, where the person is new. */
  onTour?: () => void;
}) {
  const Top = headingAs;
  const Sub = headingAs === "h1" ? "h2" : "h3";
  const sample = data.sample === true;
  const next = nextLine(data.next[0]);
  const nowStep = data.road.find((s) => s.state === "now");
  const nowLine = data.nowLine ?? null;
  // Under the person's step: when it should end (the case page's own line where it has one), then what comes next.
  const nowExtra =
    nowStep && (nowLine || next)
      ? {
          [nowStep.id]: (
            <span className="block space-y-1">
              {nowLine ? <span className="block">{keepNext(nowLine)}</span> : null}{" "}
              {next ? <span className="block font-semibold">{keepNext(next)}</span> : null}
            </span>
          ),
        }
      : {};
  const places = data.places ?? [];
  const done = data.road.filter((s) => s.state === "done");
  const ahead = data.road.filter((s) => s.state !== "done");
  // People like you is placed by a receipt's month: without one, the part says how to get it; with one it waits, as before.
  const hasReceipt = data.numbers.some((n) => n.kind === "receipt");
  return (
    <div className="space-y-10">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <Top className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Your green card</Top>{" "}
          {sample ? (
            <Badge variant="outline" className="border-dashed font-normal">
              Sample
            </Badge>
          ) : null}
        </div>{" "}
        <p className="mt-3 max-w-2xl text-lg leading-relaxed">
          <KeepWhole>{openingLine(data.now, { sample })}</KeepWhole>
        </p>{" "}
        {sample ? (
          <p className="mt-2 flex max-w-2xl flex-wrap items-center gap-x-4 text-base text-muted-foreground">
            <span>Add a USCIS receipt or your PERM case below, and this becomes your own road.</span>{" "}
            {onTour ? (
              <button type="button" onClick={onTour} className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
                <SignpostIcon aria-hidden="true" weight="bold" className="size-4" /> Take a short tour
              </button>
            ) : null}
          </p>
        ) : null}
      </header>{" "}

      <section aria-labelledby="where-you-are" data-answer="" data-tour="gc-road">
        <Sub id="where-you-are" className="sr-only">
          Where you are
        </Sub>{" "}
        {/* Across on a wide screen, every step. On a phone the finished steps fold into one line, so the person's own
            step and their numbers come first. */}
        <div className="hidden md:block">
          <CaseRoadView steps={data.road} extra={nowExtra} sample={sample} />
        </div>{" "}
        <div className="space-y-3 md:hidden">
          {done.length > 0 ? (
            <Fold name="steps-done" summary={`${done.length} ${done.length === 1 ? "step" : "steps"} done: ${done.map((d) => d.name).join(", ")}`}>
              <CaseRoadView steps={done} className="mt-3" sample={sample} />
            </Fold>
          ) : null}{" "}
          <CaseRoadView steps={ahead} extra={nowExtra} sample={sample} />
        </div>
      </section>{" "}

      {places.length > 0 ? (
        <section aria-labelledby="your-place">
          <Sub id="your-place" className="font-heading text-2xl font-bold">
            Your place in line
          </Sub>{" "}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
            {places.map((p) => (
              <PlaceCard key={p.key} p={p} headingAs={Sub === "h2" ? "h3" : "h4"} />
            ))}
          </div>
        </section>
      ) : null}{" "}

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
        <section aria-labelledby="your-numbers" data-tour="gc-numbers">
          <Sub id="your-numbers" className="font-heading text-2xl font-bold">
            Your numbers
          </Sub>{" "}
          {data.numbers.length > 0 ? (
            <ul className="mt-4 divide-y-2 divide-border border-y-2 border-border">
              {data.numbers.map((n) => (
                <NumberRow key={n.key} n={n} steps={steps} roadHeading={Sub === "h2" ? "h3" : "h4"} />
              ))}
            </ul>
          ) : (
            <p className="mt-4 border-y-2 border-border py-4 text-base">
              <KeepWhole>
                {"Nothing of yours here yet. Add the receipt number on a USCIS notice, or your PERM case, and each one " +
                  "shows here with its status and the day it began."}
              </KeepWhole>
            </p>
          )}{" "}
          <div className="mt-4 flex flex-wrap gap-x-6">
            <Link href="/dashboard#add-receipt" className="inline-flex min-h-11 items-center gap-2 font-semibold link">
              <PlusIcon aria-hidden="true" weight="bold" className="size-4" /> Add a USCIS receipt
            </Link>{" "}
            {data.numbers.length === 0 ? (
              <Link href="/cases/new" className="inline-flex min-h-11 items-center gap-2 font-semibold link">
                <PlusIcon aria-hidden="true" weight="bold" className="size-4" /> Add your PERM case
              </Link>
            ) : null}
          </div>
        </section>{" "}

        <div className="space-y-10">
          {data.doNow ? (
            <section aria-labelledby="do-now" className="object border-l-4 border-l-[var(--chart-yellow)] p-5">
              <Sub id="do-now" className="font-heading text-lg font-bold">
                To do now
              </Sub>{" "}
              <p className="mt-2 text-base">
                <Link href={data.doNow.href} className="link">
                  <KeepWhole>{data.doNow.label}</KeepWhole>
                </Link>
              </p>
            </section>
          ) : null}{" "}

          {data.next.length > 0 ? (
            <section aria-labelledby="whats-next">
              <Sub id="whats-next" className="font-heading text-xl font-bold">
                What&apos;s next
              </Sub>{" "}
              <ol className="mt-3 space-y-3">
                {data.next.map((s, i) => (
                  <li key={s.label} className="grid grid-cols-[1.75rem_1fr] gap-2 [&>*]:min-w-0">
                    <span aria-hidden="true" className="font-mono text-base font-bold text-muted-foreground">
                      {i + 1}
                    </span>{" "}
                    <span>
                      <span className="block font-semibold">
                        {s.href ? (
                          <Link href={s.href} className="link">
                            <KeepWhole>{s.label}</KeepWhole>
                          </Link>
                        ) : (
                          <KeepWhole>{s.label}</KeepWhole>
                        )}
                      </span>{" "}
                      {s.window ? <span className="block text-sm">{`Likely ${s.window}`}</span> : null}{" "}
                      {s.note ? (
                        <span className="block text-sm text-muted-foreground">
                          <KeepWhole>{s.note}</KeepWhole>
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}{" "}

          {!data.peers && !hasReceipt ? (
            <section aria-labelledby="people-like-you" data-tour="gc-peers">
              <Sub id="people-like-you" className="font-heading text-xl font-bold">
                People like you
              </Sub>{" "}
              <p className="mt-3 text-base leading-relaxed">
                <KeepWhole>
                  {"Add a USCIS receipt and this shows how many of the cases filed online the same month USCIS has " +
                    "decided, and where yours stands among them."}
                </KeepWhole>
              </p>{" "}
              <ul className="mt-2 text-sm">
                <li>
                  <Link href="/uscis-processing-times" className="link inline-flex min-h-11 items-center">
                    USCIS processing times
                  </Link>
                </li>{" "}
                <li>
                  <Link href="/green-card-timelines" className="link inline-flex min-h-11 items-center">
                    Reported green card timelines
                  </Link>
                </li>
              </ul>
            </section>
          ) : null}{" "}

          {data.peers ? (
            <section aria-labelledby="people-like-you" data-tour="gc-peers">
              <Sub id="people-like-you" className="font-heading text-xl font-bold">
                People like you
              </Sub>{" "}
              <p className="mt-3 text-base leading-relaxed">
                <KeepWhole>{data.peers.line}</KeepWhole>
              </p>{" "}
              {data.peers.rows.length > 0 ? (
                <dl className="mt-3 space-y-3">
                  {data.peers.rows.map((r) => (
                    <div key={r.kind} data-source-kind={r.kind}>
                      <dt className="text-sm font-bold">{KIND_LABELS[r.kind]}</dt>{" "}
                      <dd className="text-sm leading-relaxed text-muted-foreground">
                        <KeepWhole>{r.text}</KeepWhole>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}{" "}
              <p className="mt-3 text-sm">
                <Link href={data.peers.href} className="link inline-flex min-h-11 items-center">
                  All the figures
                </Link>
              </p>
            </section>
          ) : null}{" "}

          <section aria-labelledby="your-alerts" data-tour="gc-alerts">
            <Sub id="your-alerts" className="font-heading text-xl font-bold">
              Your alerts
            </Sub>{" "}
            {data.alerts.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {data.alerts.map((a) => (
                  <li key={a.label} className="flex flex-wrap items-baseline justify-between gap-x-3 [&>*]:min-w-0">
                    <Link href={a.href} className="link">
                      <KeepWhole>{a.label}</KeepWhole>
                    </Link>{" "}
                    <span className="text-sm text-muted-foreground">{channelWords(a)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <p className="mt-3 text-base leading-relaxed">
                  <KeepWhole>
                    {"Nothing yet. A USCIS receipt you add can email you each time its status changes, and a PERM " +
                      "case you save with its number is watched at DOL."}
                  </KeepWhole>
                </p>{" "}
                <p className="mt-1 text-sm">
                  <Link href="/settings#notifications" className="link inline-flex min-h-11 items-center">
                    Your alert settings
                  </Link>
                </p>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** The road's "now" line keeps program names whole: the sentence names forms ("your I-140 decision"). */
function keepNext(line: string): ReactNode {
  return <KeepWhole>{line}</KeepWhole>;
}

/** One number: its form and number, its status and since when, the one line that places it, and the rest folded. */
function NumberRow({ n, steps, roadHeading }: { n: HomeNumber; steps: StepTimesDoc | null; roadHeading: "h3" | "h4" }) {
  const since = n.since ? formatAsOf(n.since) ?? n.since : null;
  const visits = n.road?.visits ?? [];
  const approved = n.block?.mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  return (
    <li className="py-4">
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold">
          <KeepWhole>{n.form}</KeepWhole>
        </span>{" "}
        <Link href={n.href} className="link font-mono text-base">
          {n.number}
        </Link>
      </p>{" "}
      <p className="mt-2 flex flex-wrap items-center gap-2 text-base">
        {n.grp ? <ReceiptStatusBadge grp={n.grp} /> : null}{" "}
        <span>
          {n.status ?? "Not read yet"}
          {since ? <span className="text-muted-foreground">{`, since ${since}`}</span> : null}
        </span>
      </p>{" "}
      {n.compare ? (
        <p className="mt-2 text-base">
          <KeepWhole>{n.compare}</KeepWhole>
        </p>
      ) : null}{" "}
      {n.insight ? (
        <p className="mt-2 text-base text-muted-foreground">
          <KeepWhole>{n.insight}</KeepWhole>
        </p>
      ) : null}{" "}
      <div className="mt-1">
        {visits.length > 1 ? (
          <Fold name="road" summary={`Its road so far: ${visits.length} statuses`}>
            <ReceiptRoad road={receiptRoad(visits)} form={n.form} source={n.road!.source} steps={steps} title="Its road so far" headingAs={roadHeading} />
          </Fold>
        ) : null}{" "}
        {n.block ? (
          <Fold name="block" summary={`Its block, ${n.block.id}: ${formatShareOf(approved, n.block.mix.total)} approved`}>
            <div className="mt-2 max-w-md">
              <BlockMixBar mix={n.block.mix} size="sm" label={`The cases in ${n.block.id} by status`} />{" "}
              <Link href={`/uscis-receipt-blocks/${n.block.id}`} className="mt-2 inline-flex min-h-11 items-center text-sm link">
                Every case around it
              </Link>
            </div>
          </Fold>
        ) : null}
      </div>{" "}
      <p className="text-sm text-muted-foreground">
        {n.alert === "on" ? "You get an email when it changes." : n.alert === "pending" ? "Confirm the email we sent to start its alerts." : "No alert on it yet."}
      </p>
    </li>
  );
}

/**
 * One line the person stands in: how many are ahead (DOL's analyst queue drawn as the case page's queue bar, month by
 * month), then the estimate and what it rests on, dated; or, with nothing to place them by, what to add.
 */
function PlaceCard({ p, headingAs: H }: { p: HomePlace; headingAs: "h3" | "h4" }) {
  const [lead, ...rest] = p.lines;
  return (
    <article className="object p-5" data-place={p.key}>
      <H className="font-heading text-lg font-bold">
        <KeepWhole>{p.title}</KeepWhole>
      </H>{" "}
      {p.months && p.months.length > 0 ? (
        <QueueBar rows={p.months} perDay={p.perDay ?? null} className="mt-3" />
      ) : p.ahead ? (
        <p className="mt-3">
          <span className="block font-heading text-3xl font-bold tabular-nums">{p.ahead.figure}</span>{" "}
          <span className="block text-base">{p.ahead.words}</span>
        </p>
      ) : null}{" "}
      {lead ? (
        <p className={p.ahead || p.months ? "mt-3 text-base font-semibold" : "mt-3 text-base"}>
          <KeepWhole>{lead}</KeepWhole>
        </p>
      ) : null}{" "}
      {rest.map((l) => (
        <Fragment key={l}>
          {" "}
          <p className="mt-2 text-sm text-muted-foreground">
            <KeepWhole>{l}</KeepWhole>
          </p>
        </Fragment>
      ))}{" "}
      <p className="mt-2 text-sm">
        <Link href={p.href} className="link inline-flex min-h-11 items-center">
          {p.href.startsWith("/cases/") ? "Your case's estimate, in full" : p.href === "/visa-bulletin" ? "The visa bulletin" : "The green card line, in full"}
        </Link>
      </p>
    </article>
  );
}

/** A fold that looks like one: a caret that turns when it opens, the whole line a 44px target. */
function Fold({ summary, name, children }: { summary: string; name: string; children: ReactNode }) {
  return (
    <details className="group" data-fold={name}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <CaretRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 group-open:rotate-90" />
        <KeepWhole>{summary}</KeepWhole>
      </summary>
      {children}
    </details>
  );
}
