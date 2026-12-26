/**
 * DaySevenCheckIn Email Template
 * Sent once, a week after an account is made (convex/daySevenEmail.ts), written around the person's own case and
 * ending with one question a person answers by reply. The same card is the check-in about every 60 days after it
 * (`occasion: "checkIn"`, convex/checkInEmail.ts): only the lead, the question and the footer change. The words come
 * from convex/lib/daySeven.ts:
 *
 * - **road**: someone waiting on their own green card. It opens on the step their road is on, then how far along that
 *   is, what happens on it and what we watch for it, then their journey.
 * - **cases**: a case manager (or someone waiting with no green card road). It opens on the next deadline, or on how
 *   many cases there are, then what we watch, then their cases.
 * - **none**: no case yet. One line on what adding one does, and the button to add it.
 *
 * Account mail: its way out is Settings, under Notifications (the footer's link), never a token page.
 */

import { EmailLayout, LineLink, MainButton, NextStep, Para, RoadBar, SignOff, type EmailHeroProps } from "./components";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";
import { noteQuestion, type DaySevenContent, type NoteOccasion } from "../../convex/lib/daySeven";

export interface DaySevenCheckInProps {
  content: DaySevenContent;
  /** The day-7 note (the default) or the check-in about every 60 days after it. */
  occasion?: NoteOccasion;
  baseUrl?: string;
  settingsUrl?: string;
}

/** How each note opens: the day-7 note says when the account was made; the check-in, that it's a check-in. */
const OPENING: Record<NoteOccasion, string> = {
  daySeven: "You made your PERM Tracker account a week ago.",
  checkIn: "A short check-in from PERM Tracker.",
};

/** Why the note came, in the footer, and how to stop it. */
const FOOTER: Record<NoteOccasion, string> = {
  daySeven: "We send this once, a week after an account is made.",
  checkIn: "We send this about every two months, written around your own cases. Turning off product updates in Settings stops it.",
};

/** The lead under the greeting, the button and its page, for each version and side. */
function framing(c: DaySevenContent, occasion: NoteOccasion): { lead: string; cta: string; ctaPath: string; preview: string } {
  const waiting = c.side === "waiting";
  const open = OPENING[occasion];
  const when = occasion === "checkIn" ? "today" : "a week in";
  switch (c.body.kind) {
    case "road":
      return {
        lead: `${open} Here's where your case stands.`,
        cta: "Open your journey",
        ctaPath: "/dashboard",
        preview: c.body.step ? `${c.body.title}, ${c.body.step.replace(/^Now: /, "now at ")}.` : `Where your case stands, ${when}.`,
      };
    case "cases": {
      const n = c.body.count;
      const lead =
        occasion === "checkIn"
          ? waiting
            ? `${open} ${n === 1 ? "Your case is saved in your account." : `Your ${n} cases are saved in your account.`}`
            : `${open} You have ${n} ${n === 1 ? "case" : "cases"} in your account.`
          : waiting
            ? n === 1
              ? "You made your PERM Tracker account a week ago, and your case is saved in it."
              : `You made your PERM Tracker account a week ago, and your ${n} cases are saved in it.`
            : `You made your PERM Tracker account a week ago, and you have ${n} ${n === 1 ? "case" : "cases"} in it.`;
      return waiting
        ? { lead, cta: "Open your journey", ctaPath: "/dashboard", preview: `Where your case stands, ${when}.` }
        : { lead, cta: "Open your cases", ctaPath: "/cases", preview: `Your cases and what's next, ${when}.` };
    }
    case "none":
      return waiting
        ? {
            lead: `${open} Add your DOL case number, or a USCIS receipt number, and your road fills in: the step you're on, what happens on it, and how people who filed when you did are getting on.`,
            cta: "Add your case",
            ctaPath: "/dashboard",
            preview: "Add your case number and your road fills in.",
          }
        : {
            lead: `${open} Add your first case and it works out every deadline from the dates you enter, with a reminder before each one.`,
            cta: "Create your first case",
            ctaPath: "/cases/new",
            preview: "Add your first case and every deadline is worked out for you.",
          };
  }
}

/** What each version opens on. */
function opening({ side, body }: DaySevenContent): EmailHeroProps {
  switch (body.kind) {
    case "road":
      return body.step ? { title: body.step, line: body.title, tint: "blue" } : { title: body.title, tint: "blue" };
    case "cases":
      return body.next
        ? { title: `Next deadline: ${body.next.day}`, line: `${body.next.what}, ${body.next.caseName}`, tint: "wait" }
        : { title: body.count === 1 ? "Your case is saved" : `Your ${body.count} cases are saved`, tint: "lime", picture: "folder" };
    case "none":
      return side === "waiting"
        ? { title: "Add your case number and your road fills in", tint: "lime", picture: "signpost" }
        : { title: "Add your first case", tint: "lime", picture: "folder" };
  }
}

export function DaySevenCheckIn({
  content,
  occasion = "daySeven",
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
}: DaySevenCheckInProps) {
  const f = framing(content, occasion);
  const { body } = content;
  const own = body.kind === "road" ? { href: body.href, label: "See every step" } : body.kind === "cases" && body.next ? { href: body.next.href, label: "Open this case" } : null;
  return (
    <EmailLayout previewText={f.preview} settingsUrl={settingsUrl} footerText={FOOTER[occasion]} hero={opening(content)}>
      <Para>{`Hi ${content.name},`}</Para>
      <Para>{f.lead}</Para>
      {body.kind === "road" ? (
        <>
          {body.track ? <RoadBar {...body.track} /> : null}
          {body.normal ? <Para>{body.normal}</Para> : null}
          {body.place ? <Para>{body.place}</Para> : null}
        </>
      ) : null}
      {body.kind === "none" ? null : body.watch.map((w) => <Para key={w}>{w}</Para>)}
      {own ? <LineLink href={`${baseUrl}${own.href}`}>{own.label}</LineLink> : null}
      <MainButton href={`${baseUrl}${f.ctaPath}`}>{f.cta}</MainButton>
      <NextStep title={noteQuestion(occasion)} body="Reply to this email and tell us. A person reads every reply." />
      <SignOff />
    </EmailLayout>
  );
}

/** Preview props for the React Email dev server: the waiting side's road. */
DaySevenCheckIn.PreviewProps = {
  content: {
    side: "waiting",
    name: "Jordan",
    body: {
      kind: "road",
      title: "Your green card",
      step: "Now: I-140",
      track: { states: ["done", "done", "done", "now", "ahead", "ahead"], next: "Visa availability" },
      normal: "USCIS decides the immigrant petition.",
      watch: ["Each Monday, your summary email shows where it stands."],
      href: "/cases/sample-case-id",
    },
  },
  baseUrl: SITE_URL,
} satisfies DaySevenCheckInProps;
