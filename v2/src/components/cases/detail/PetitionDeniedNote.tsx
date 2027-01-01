import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { deniedPetition, REVOKED_APPEAL_DAYS, type DeniedPetitionInput } from "@convex/lib/perm/calculators/deniedPetition";
import { MOTION_DAYS, MOTION_MAIL_DAYS } from "@convex/lib/perm/calculators/motionDeadline";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { isSelfPetition, needsLaborCertification } from "@/lib/perm";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { MotionWaitLink } from "./MotionWaitLink";

const day = (d: string) => longDate(d) ?? d;

/**
 * What can come after a denied I-140, I-360, I-526 or I-130, or one whose approval USCIS took back: the one next step, then the appeal and the motion with their
 * last day (convex/lib/perm/calculators/deniedPetition.ts, with the regulations it's read from), who may file them, and a
 * new petition. No odds: USCIS publishes none for one case.
 */
export function PetitionDeniedNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const c = caseData as DeniedPetitionInput & { i485FilingDate?: string | null; i485ApprovalDate?: string | null; i485DenialDate?: string | null };
  const denied = deniedPetition(c);
  if (!denied) return null;
  const { form, due, dueIfMailed, revoked, motion } = denied;
  const today = readerToday();
  const over = today > dueIfMailed;
  const motionOver = today > motion.dueIfMailed;
  const mailed = dueIfMailed !== due ? `, or ${day(dueIfMailed)} if USCIS mailed the decision` : "";
  const who = form === "I-130" ? "the relative who filed the petition" : isSelfPetition(c) || form !== "I-140" ? "whoever filed the petition" : "the employer that filed the petition";
  const items: { title: string; body: ReactNode }[] = [
    {
      title: "Appeal the denial",
      body: (
        <>
          <KeepWhole>
            {`${denied.to === "BIA"
              ? `The Board of Immigration Appeals hears the appeal, on Form ${denied.on}, sent to USCIS.`
              : `USCIS's Administrative Appeals Office hears the appeal, on Form ${denied.on}. The decision itself says whether you can appeal.`}${revoked ? " An approval that ended automatically, as when the petition is withdrawn, has no appeal." : ""}`}
          </KeepWhole>{" "}
          <NewTabLink href={denied.to === "BIA" ? "https://www.uscis.gov/eoir-29" : "https://www.uscis.gov/i-290b"} className="link">
            <KeepWhole>{`Form ${denied.on} at USCIS`}</KeepWhole>
          </NewTabLink>
        </>
      ),
    },
    {
      title: "Or ask USCIS to look again",
      body: <><KeepWhole>{`This is a motion to reopen, with new facts, or to reconsider, when the decision got the law or policy wrong. The motion goes on Form I-290B${revoked && !motionOver ? `. A motion has longer than the appeal: until ${day(motion.due)}${motion.dueIfMailed !== motion.due ? `, or ${day(motion.dueIfMailed)} by mail` : ""}` : motionOver ? ". USCIS can still take a late motion to reopen when the delay was reasonable and beyond the petitioner's control" : ", by the same day"}.`}</KeepWhole>{" "}<MotionWaitLink /></>,
    },
    { title: "Who files the appeal", body: <KeepWhole>{`Only ${who}, or their attorney. The person the petition was filed for can't${form === "I-130" ? "" : ", unless they were the one who filed"}${revoked && form === "I-140" ? " or USCIS has agreed they moved to a new job under the I-485 job change rule" : ""}.`}</KeepWhole> },
    {
      title: "File again",
      body: (
        <KeepWhole>
          {`A new ${form} can answer what the decision named.${form === "I-140" && needsLaborCertification(c) ? " Ask the attorney whether the same PERM can be used again." : ""}`}
        </KeepWhole>
      ),
    },
    ...(c.i485FilingDate && !c.i485ApprovalDate && !c.i485DenialDate
      ? [{ title: "The I-485 rests on this petition", body: <KeepWhole>Ask a lawyer about the right to stay and work now, before USCIS decides the I-485.</KeepWhole> }]
      : []),
  ];
  return (
    <section aria-label={`What can come after a ${revoked ? "revoked" : "denied"} ${form}`} className={cn("border-2 border-border bg-tint p-4 text-base leading-relaxed", className)}>
      <h3 className="font-heading text-lg font-bold">What can come next</h3>{" "}
      <p className="mt-2 font-semibold">
        <KeepWhole>
          {over
            ? `The next step: ask an immigration attorney about a new ${form}. The ${revoked ? `${REVOKED_APPEAL_DAYS} days to appeal` : `${MOTION_DAYS} days to appeal or file a motion`} ended on ${day(dueIfMailed)}.`
            : `The next step: take the decision to an immigration attorney now. USCIS has to receive an appeal${revoked ? "" : " or a motion"} by ${day(due)}${mailed}.`}
        </KeepWhole>
      </p>{" "}
      {over ? null : (
        <p className="mt-1">
          <KeepWhole>{`That's ${revoked ? REVOKED_APPEAL_DAYS : MOTION_DAYS} days from the date on the decision, ${MOTION_MAIL_DAYS} more for mail.${revoked ? "" : ` If USCIS took back an approval already given, an appeal has only ${REVOKED_APPEAL_DAYS} days, or ${REVOKED_APPEAL_DAYS + MOTION_MAIL_DAYS} by mail.`}`}</KeepWhole>
        </p>
      )}{" "}
      <ul className="mt-3 space-y-3">
        {items.map((i) => (
          <li key={i.title}>
            <span className="block font-semibold"><KeepWhole>{i.title}</KeepWhole></span> <span className="block">{i.body}</span>{" "}
          </li>
        ))}
      </ul>
    </section>
  );
}
