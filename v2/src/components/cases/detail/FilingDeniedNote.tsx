import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { deniedFiling, type DeniedFiling, type DeniedFilingForm, type DeniedOf } from "@convex/lib/perm/calculators/deniedFiling";
import { caseBasisOf } from "@convex/lib/perm/greenCard";
import { MOTION_DAYS, MOTION_MAIL_DAYS } from "@convex/lib/perm/calculators/motionDeadline";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { MotionWaitLink } from "./MotionWaitLink";

const day = (d: string) => longDate(d) ?? d;

/** What the last day is for, inside "USCIS has to receive ___ by". */
const WHAT = { hearing: "a request for a hearing", appeal: "an appeal or a motion", motion: "a motion" } as const;

/** Who may file against each petition; the rest are filed by the person themself. */
const PETITIONER: Partial<Record<DeniedFilingForm, string>> = {
  "I-129": "the employer or agent that filed the petition",
  "I-129F": "the US citizen who filed the petition",
  "I-730": "the person with asylum who filed the petition",
};
const STAY = "Ask a lawyer about the right to stay and work now, and before any travel.";

type Item = { title: string; body: string; link?: { href: string; text: string }; motion?: true };

/**
 * The ways on, each from the regulation deniedFiling.ts quotes. `onAsylum`: an asylum case's travel document is advance
 * parole or a refugee travel document, and only the second can be appealed (8 CFR 223.2(g)), so both are said.
 */
function waysOn({ form, review, revoked }: DeniedFiling, over: boolean, onAsylum: boolean): Item[] {
  const items: Item[] = [];
  if (review === "hearing") {
    items.push({
      title: "Ask for a hearing",
      body: "The request goes on Form N-336, and a different USCIS officer goes over the case again. USCIS generally rejects a late one.",
      link: { href: "https://www.uscis.gov/n-336", text: "Form N-336 at USCIS" },
    });
  }
  if (review === "appeal") {
    items.push({
      title: "Appeal the denial",
      body:
        form === "I-821"
          ? "USCIS's Administrative Appeals Office hears the appeal, on Form I-290B. If a notice to appear in immigration court came with the decision, there's no appeal, and the judge decides TPS from the start."
          : `USCIS's Administrative Appeals Office hears the appeal, on Form I-290B.${revoked ? " An approval that ended automatically, as when the petition is withdrawn, has no appeal." : ""}`,
      link: { href: "https://www.uscis.gov/i-290b", text: "Form I-290B at USCIS" },
    });
  }
  if (review === "appeal" || review === "motion") {
    const late = over ? " USCIS can still take a late motion to reopen when the delay was reasonable and beyond the control of whoever filed." : "";
    items.push({
      title: review === "appeal" ? "Or ask USCIS to look again" : "Ask USCIS to look again",
      body: `This is a motion to reopen, with new facts, or to reconsider, when the decision got the law or policy wrong. The motion goes on Form I-290B.${late}`,
      motion: true,
      ...(review === "motion" ? { link: { href: "https://www.uscis.gov/i-290b", text: "Form I-290B at USCIS" } } : {}),
    });
  }
  if (form === "I-751") {
    items.push({ title: "There's no appeal", body: "An immigration judge can go over the denial in removal proceedings, where the government has to show the denial was right." });
  } else if (form === "I-131" && onAsylum) {
    items.push({ title: "An appeal, for a refugee travel document", body: `A denied refugee travel document can be appealed on Form I-290B, within the same ${MOTION_DAYS} days. A denied advance parole request can't be.` });
  } else if (review === "motion") {
    items.push({ title: "There's no appeal", body: form === "I-131" ? "A denied advance parole request can't be appealed. A denied reentry permit or refugee travel document can." : `A denied ${form} can't be appealed.` });
  }
  if (review === "none") items.push({ title: "There's no appeal and no motion", body: "The rules allow neither on a denied DACA request." });
  const who = PETITIONER[form];
  if (who) items.push({ title: "Who files the appeal", body: `Only ${who}, or their attorney.` });
  if (form === "I-730") items.push({ title: "File again", body: "A new I-730 has to be filed within two years of the day asylum was granted, unless USCIS allows longer for humanitarian reasons." });
  else if (form !== "I-751" && form !== "I-821D") items.push({ title: "File again", body: `A new ${form} can answer what the decision named, if the time to file one hasn't passed.` });
  if (form === "I-751") items.push({ title: "The right to stay", body: "USCIS ends the green card on the date of the decision. Ask a lawyer before any travel, and about working until a judge decides." });
  else if (form !== "N-400" && form !== "I-129F" && form !== "I-730") items.push({ title: "The right to stay", body: STAY });
  return items;
}

/**
 * What can come after a denied filing that isn't a green card petition or an I-485: the one next step with its last day,
 * then the ways on (convex/lib/perm/calculators/deniedFiling.ts, with the regulations it's read from). No odds: USCIS
 * publishes none for one case. `of` reads the I-539, work permit or travel document a case holds beside its own filing.
 */
export function FilingDeniedNote({ caseData, of = "case", className }: { caseData: Record<string, unknown>; of?: DeniedOf; className?: string }): ReactNode {
  const denied = deniedFiling(caseData as Parameters<typeof deniedFiling>[0], of);
  if (!denied) return null;
  const { form, review, last, revoked } = denied;
  const over = !!last && readerToday() > last.dueIfMailed;
  const mailed = last && last.dueIfMailed !== last.due ? `, or ${day(last.dueIfMailed)} if USCIS mailed the decision` : "";
  const next =
    !last || review === "none"
      ? "The next step: ask an immigration attorney what else is open to you, and about the right to stay."
      : over
        ? `The next step: ask an immigration attorney what's still open. The ${MOTION_DAYS} days to file ${WHAT[review]} ended on ${day(last.dueIfMailed)}.`
        : `The next step: take the decision to an immigration attorney now. USCIS has to receive ${WHAT[review]} by ${day(last.due)}${mailed}.`;
  return (
    <section aria-label={`What can come after a ${revoked ? "revoked" : "denied"} ${form}`} className={cn("border-2 border-border bg-tint p-4 text-base leading-relaxed", className)}>
      <h3 className="font-heading text-lg font-bold">What can come next</h3>{" "}
      <p className="mt-2 font-semibold">
        <KeepWhole>{next}</KeepWhole>
      </p>{" "}
      {last && !over ? (
        <p className="mt-1">
          <KeepWhole>{`That's ${MOTION_DAYS} days from the date on the decision, ${MOTION_MAIL_DAYS} more for mail.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <ul className="mt-3 space-y-3">
        {waysOn(denied, over, caseBasisOf(caseData as Parameters<typeof caseBasisOf>[0]) === "asylum").map((i) => (
          <li key={i.title}>
            <span className="block font-semibold">{i.title}</span>{" "}
            <span className="block">
              <KeepWhole>{i.body}</KeepWhole>{" "}
              {i.link ? (
                <NewTabLink href={i.link.href} className="link">
                  <KeepWhole>{i.link.text}</KeepWhole>
                </NewTabLink>
              ) : null}
              {i.link && i.motion ? ". " : null}
              {i.motion ? <MotionWaitLink /> : null}
            </span>{" "}
          </li>
        ))}
      </ul>
    </section>
  );
}
