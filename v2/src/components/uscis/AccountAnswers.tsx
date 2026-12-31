"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { filedDay, uscisAsks, type AskKind } from "@/lib/uscis/accountAsks";
import { caseWait, type GroupFigures } from "@/lib/uscis/accountWait";
import type { PastedCase } from "@/lib/uscis/pastedInput";
import { cn } from "@/lib/utils";

/** The edge by what it means for the person: something to do, good news, bad news, or nothing. */
const EDGE: Record<AskKind, string> = {
  evidence: "border-l-data-warn bg-data-warn/15",
  appointment: "border-l-data-warn bg-data-warn/15",
  approved: "border-l-data-good bg-soft-good",
  denied: "border-l-data-bad",
  watch: "border-l-foreground",
  nothing: "border-l-foreground",
};

function Answer({ question, headline, className, children }: { question: string; headline: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("border-2 border-l-8 border-foreground bg-card p-4", className)}>
      <h4 className="text-base text-soft">{question}</h4>{" "}
      <p className="mt-1 font-heading text-xl font-bold leading-tight">{keepWhole(headline)}</p>{" "}
      <div className="mt-2 text-base leading-relaxed">{children}</div>
    </div>
  );
}

/**
 * The questions a person opens their case with, answered before its details: does USCIS want something from me, is my
 * wait normal, and when can I ask. `group` is what we hold on everyone who filed the same month; without it the first
 * stands alone. Its links never load ahead: a page fetched before a tap would tell our server which form was pasted.
 */
export function AccountAnswers({ c, today, group }: { c: PastedCase; today: string; group: GroupFigures | null }) {
  const ask = uscisAsks(c, today);
  if (!ask) return null;
  const over = ask.kind === "approved" || ask.kind === "denied";
  const wait = over ? null : caseWait(c.form, filedDay(c), today, group);
  return (
    <div className={cn("mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0", wait && "lg:grid-cols-2")}>
      <Answer question="Do you need to do anything?" headline={ask.headline} className={EDGE[ask.kind]}>
        <p className="m-0">{keepWhole(ask.line)}</p>
      </Answer>{" "}
      {wait ? (
        <Answer question="Is your wait normal?" headline={wait.headline} className="border-l-data-info">
          <p className="m-0">
            {keepWhole(wait.line)}
            {wait.ahead ? ` ${wait.ahead}` : null}
          </p>{" "}
          <p className="m-0 mt-1 flex flex-wrap gap-x-5">
            <IntentLink href={wait.href} prefetch={false} className="link inline-flex min-h-11 items-center">{wait.linkWords}</IntentLink>{" "}
            <IntentLink href={`/tools/uscis-case-inquiry?form=${c.form}`} prefetch={false} className="link inline-flex min-h-11 items-center">When can you ask USCIS?</IntentLink>
          </p>
        </Answer>
      ) : null}
    </div>
  );
}
