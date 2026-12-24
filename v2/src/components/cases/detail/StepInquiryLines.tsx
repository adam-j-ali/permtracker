"use client";

import { Fragment } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { FoldCaret } from "@/components/data/Fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { canAskNow, inquirySegments, waitsToAsk, type Segment, type StepInquiry } from "@/lib/caseInquiry";
import { stepNewsLines } from "@/lib/caseStepNews";
import { cn } from "@/lib/utils";
import { SavedFactAsk } from "./SavedFactAsk";

/** The congressional inquiry guide: when an office can ask for you, its privacy release, and what comes after. */
const CONGRESS_GUIDE = "/guides/uscis-congressional-inquiry";

/**
 * Under a pending USCIS step: whether the case can be asked about yet, from USCIS's posted cutoff
 * (src/lib/caseInquiry.ts), with the case inquiry tool opened on the step's form and, once a question is open, the
 * congressional inquiry guide. Green once it can be asked about, yellow while it waits, plain when the cutoff couldn't
 * be read: the site's one status code. Under it, what changed for that step lately (src/lib/caseStepNews.ts). On the case manager's side (`markPrivate`) the office and the dates from the
 * client's receipt carry `data-private`, so the screen-sharing mask blurs them.
 */
export function StepInquiryLines({
  inquiries,
  whose = "your",
  markPrivate = false,
  asks = false,
  className,
}: {
  inquiries: readonly StepInquiry[];
  whose?: "your" | "this";
  markPrivate?: boolean;
  /** Put the question about the inquiry email under these: on one place a page. */
  asks?: boolean;
  className?: string;
}) {
  if (inquiries.length === 0) return null;
  return (
    <div className={cn("space-y-3", className)}>
      {inquiries.map((s) => (
        <InquiryLine key={s.step} s={s} whose={whose} markPrivate={markPrivate} />
      ))}{" "}
      {asks ? <SavedFactAsk uses={["inquiry"]} /> : null}
    </div>
  );
}

function InquiryLine({ s, whose, markPrivate }: { s: StepInquiry; whose: "your" | "this"; markPrivate: boolean }) {
  const open = canAskNow(s);
  const waits = waitsToAsk(s);
  const news = stepNewsLines(s, whose);
  const lately = news.filter((n) => n.key !== "over");
  return (
    <div
      className={cn("border-l-[6px] pl-3", open ? "border-l-data-good" : waits ? "border-l-data-warn" : "border-l-border")}
      data-testid={`inquiry-${s.step}`}
    >
      <p className="text-base leading-relaxed">
        <Words segments={inquirySegments(s, whose)} markPrivate={markPrivate} />
      </p>{" "}
      <p className="flex flex-wrap gap-x-5">
        <Link
          href={`/tools/uscis-case-inquiry?form=${encodeURIComponent(s.form)}`}
          className="link inline-flex min-h-11 items-center text-base font-semibold"
        >
          {/* One run of text, so a narrow screen wraps inside it and the arrow stays with the last word. */}
          <span>
            When and how to ask{" "}
            <span className="whitespace-nowrap">
              USCIS <ArrowRightIcon className="inline size-4 align-[-0.125em]" weight="bold" aria-hidden="true" />
            </span>
          </span>
        </Link>{" "}
        {open ? (
          <Link href={CONGRESS_GUIDE} className="link inline-flex min-h-11 items-center text-base font-semibold">
            <span>
              How a congressional inquiry{" "}
              <span className="whitespace-nowrap">
                works <ArrowRightIcon className="inline size-4 align-[-0.125em]" weight="bold" aria-hidden="true" />
              </span>
            </span>
          </Link>
        ) : null}
      </p>{" "}
      {news.filter((n) => n.key === "over").map((n) => (
        <News key={n.key} n={n} step={s.step} markPrivate={markPrivate} />
      ))}{" "}
      {/* What moved at USCIS waits behind its own line, so the case's own answer stays the one read first. */}
      {lately.length > 0 ? (
        <details className="group/fold">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
            What changed at USCIS lately <FoldCaret className="size-4" />
          </summary>{" "}
          {lately.map((n) => (
            <News key={n.key} n={n} step={s.step} markPrivate={markPrivate} />
          ))}
        </details>
      ) : null}
    </div>
  );
}

/** One line of news on the step, with where to read more. */
function News({ n, step, markPrivate }: { n: ReturnType<typeof stepNewsLines>[number]; step: string; markPrivate: boolean }) {
  return (
    <div className="mt-2" data-testid={`news-${step}-${n.key}`}>
      <p className="text-base leading-relaxed">
        <Words segments={n.segments} markPrivate={markPrivate} />
      </p>{" "}
      {n.links ? (
        <p className="flex flex-wrap gap-x-5">
          {n.links.map((l) => (
            <Fragment key={l.href}>
              <Link href={l.href} className="link inline-flex min-h-11 items-center text-base font-semibold">
                <KeepWhole>{l.label}</KeepWhole>
              </Link>{" "}
            </Fragment>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/** A sentence in its pieces, a client's details marked for the privacy mask on the case manager's side. */
function Words({ segments, markPrivate }: { segments: readonly Segment[]; markPrivate: boolean }) {
  return segments.map((t, i) =>
    t.private && markPrivate ? (
      <span key={i} data-private>
        <KeepWhole>{t.text}</KeepWhole>
      </span>
    ) : (
      <KeepWhole key={i}>{t.text}</KeepWhole>
    ),
  );
}
