/**
 * The day's deadline reminders: one email for every deadline that hit a reminder window today, across a person's cases.
 *
 * One deadline opens on what it is and how far off, with its day large and a button to the case. Several open on the
 * count and the most urgent one, then every row, most urgent first, each its own link. No ask of any kind goes in here.
 */
import { BigDate, CloseLines, DeadlineList, distance, EmailLayout, Greeting, MainButton, Para, Small, URGENCY_TINT } from "./components";
import { caseInSentence } from "../../convex/lib/caseLabel";
import { digestItemWords } from "../../convex/lib/deadlineDigestWords";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";
import type { DeadlineDigestItem } from "../../convex/lib/reminderDigest";
import { termNotes } from "../lib/emailTerms";

export interface DeadlineDigestProps {
  /** Who it's to, as the greeting says it. */
  userName: string;
  /** The user's triggered deadlines for today, sorted most-urgent-first. */
  items: DeadlineDigestItem[];
  /** Base URL for the app. */
  baseUrl?: string;
  /** URL to manage notification settings. */
  settingsUrl?: string;
}

export function DeadlineDigest({ userName, items, baseUrl = SITE_URL, settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}` }: DeadlineDigestProps) {
  const words = digestItemWords(items);
  const first = items[0];
  const only = items.length === 1 ? first! : null;
  // A single hearing or notice has a headline of its own ("An immigration court hearing is coming up"), and so has a
  // date with its own title; a plain deadline's is only a count, so its own name and distance say more.
  const counted = /^1 (deadline|case date)\b/.test(words.headline);
  const caseUrl = (i: DeadlineDigestItem) => `${baseUrl}/cases/${i.caseId}`;
  return (
    <EmailLayout
      previewText={words.preview}
      settingsUrl={settingsUrl}
      hero={{
        title: only && counted ? `${only.deadlineType}: ${distance(only.daysUntil)}` : words.headline,
        line: only ? caseInSentence(only, "Your case") : first && !first.title ? `Most urgent: ${first.deadlineType}, ${distance(first.daysUntil)}.` : undefined,
        tint: first ? URGENCY_TINT[first.urgency] : "blue",
      }}
    >
      <Greeting name={userName} />
      {only ? (
        <>
          <BigDate deadlineDate={only.deadlineDate} daysUntil={counted || only.title ? undefined : only.daysUntil} />
          {counted || only.title ? null : <Para>{only.deadlineType}</Para>}
          {only.note ? <Para>{only.note}</Para> : null}
        </>
      ) : (
        <DeadlineList items={items.map((i) => ({ ...i, what: caseInSentence(i, "Your case"), href: caseUrl(i) }))} />
      )}
      <CloseLines items={items} />
      <MainButton href={only ? caseUrl(only) : `${baseUrl}/dashboard`}>{only ? "Open this case" : "View all cases"}</MainButton>
      {termNotes(items.flatMap((i) => [i.deadlineType, i.note])).map((note) => (
        <Small key={note}>{note}</Small>
      ))}
    </EmailLayout>
  );
}

/** Preview props for React Email dev server. */
DeadlineDigest.PreviewProps = {
  userName: "Jordan",
  baseUrl: SITE_URL,
  settingsUrl: `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
  items: [
    { caseId: "c1" as never, employerName: "Globex Corporation", beneficiaryIdentifier: "A. Rivera", deadlineType: "PWD expiration", deadlineDate: "2026-06-27", daysUntil: -2, urgency: "overdue" },
    { caseId: "c2" as never, employerName: "Acme Inc", beneficiaryIdentifier: "B. Chen", deadlineType: "PWD expiration", deadlineDate: "2026-06-30", daysUntil: 1, urgency: "urgent" },
    { caseId: "c3" as never, employerName: "Initech", beneficiaryIdentifier: "C. Okafor", deadlineType: "ETA 9089 filing window closes", deadlineDate: "2026-07-02", daysUntil: 3, urgency: "urgent" },
    { caseId: "c4" as never, employerName: "Umbrella LLC", beneficiaryIdentifier: "D. Santos", deadlineType: "RFI response due", deadlineDate: "2026-07-06", daysUntil: 7, urgency: "urgent" },
    { caseId: "c5" as never, employerName: "Stark Industries", beneficiaryIdentifier: "E. Müller", deadlineType: "I-140 filing deadline", deadlineDate: "2026-07-13", daysUntil: 14, urgency: "upcoming" },
    { caseId: "c6" as never, employerName: "Wayne Enterprises", beneficiaryIdentifier: "F. Adeyemi", deadlineType: "Recruitment window closes", deadlineDate: "2026-07-29", daysUntil: 30, urgency: "later" },
  ],
} satisfies DeadlineDigestProps;
