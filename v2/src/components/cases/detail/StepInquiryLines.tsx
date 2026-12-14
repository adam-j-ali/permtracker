"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { canAskNow, inquirySegments, type StepInquiry } from "@/lib/caseInquiry";
import { cn } from "@/lib/utils";

/** The congressional inquiry guide: when an office can ask for you, its privacy release, and what comes after. */
const CONGRESS_GUIDE = "/guides/uscis-congressional-inquiry";

/**
 * Under a pending USCIS step: whether the case can be asked about yet, from USCIS's posted cutoff
 * (src/lib/caseInquiry.ts), with the case inquiry tool opened on the step's form and, once a question is open, the
 * congressional inquiry guide. Green once it can be asked about, yellow while it waits, plain when the cutoff couldn't
 * be read: the site's one status code. On the case manager's side (`markPrivate`) the office and the dates from the
 * client's receipt carry `data-private`, so the screen-sharing mask blurs them.
 */
export function StepInquiryLines({
  inquiries,
  whose = "your",
  markPrivate = false,
  className,
}: {
  inquiries: readonly StepInquiry[];
  whose?: "your" | "this";
  markPrivate?: boolean;
  className?: string;
}) {
  if (inquiries.length === 0) return null;
  return (
    <div className={cn("space-y-3", className)}>
      {inquiries.map((s) => (
        <InquiryLine key={s.step} s={s} whose={whose} markPrivate={markPrivate} />
      ))}
    </div>
  );
}

function InquiryLine({ s, whose, markPrivate }: { s: StepInquiry; whose: "your" | "this"; markPrivate: boolean }) {
  const open = canAskNow(s);
  const waits = !open && s.kind !== "unreadable";
  return (
    <div
      className={cn("border-l-[6px] pl-3", open ? "border-l-data-good" : waits ? "border-l-data-warn" : "border-l-border")}
      data-testid={`inquiry-${s.step}`}
    >
      <p className="text-base leading-relaxed">
        {inquirySegments(s, whose).map((t, i) =>
          t.private && markPrivate ? (
            <span key={i} data-private>
              <KeepWhole>{t.text}</KeepWhole>
            </span>
          ) : (
            <KeepWhole key={i}>{t.text}</KeepWhole>
          ),
        )}
      </p>{" "}
      <p className="flex flex-wrap gap-x-5">
        <Link
          href={`/tools/uscis-case-inquiry?form=${encodeURIComponent(s.form)}`}
          className="link inline-flex min-h-11 items-center gap-1 text-base font-semibold"
        >
          When and how to ask USCIS <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>{" "}
        {open ? (
          <Link href={CONGRESS_GUIDE} className="link inline-flex min-h-11 items-center gap-1 text-base font-semibold">
            How a congressional inquiry works <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
          </Link>
        ) : null}
      </p>
    </div>
  );
}
