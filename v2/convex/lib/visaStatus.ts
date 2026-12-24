/**
 * A visa case's status on State's own page (CEAC, the Consular Electronic Application Center): every status it shows, what
 * it means in plain words, what to do about it, and the reader that turns State's words into one of them.
 *
 * SOURCES, read December 24 2026:
 * - immigrant and K visas: the embassies in Japan (jp.usembassy.gov/visas/immigrant-visas/ceac-status-check-iv-k/) and
 *   Mexico (mx.usembassy.gov/visas/family-based-immigration/fb-apply-step4/), which list the same ten;
 * - every other visa: the embassy in Japan (jp.usembassy.gov/visas/nonimmigrant-visas/visa-status-check/), five;
 * - why a case in administrative processing reads "Refused": State's notice of March 5, 2020.
 * "In Transit" is on neither embassy's list. State's page has shown it, so it's read, and its text says it's undefined.
 *
 * State's page asks for a code typed from a picture on every check, so nothing here or anywhere else asks State for a
 * status: the person looks at State's page, and picks the status or lets their own browser's extension read it.
 */

/** "iv": an immigrant visa or a K visa, by its case number. "niv": every other visa, by its DS-160. */
export type VisaKind = "iv" | "niv";

/** wait: nothing to do yet. act: the person has something to do. good: the visa is made. bad: State has closed it. */
export type VisaStatusTone = "wait" | "act" | "good" | "bad";

interface Words {
  meaning: string;
  next: string;
}

export interface VisaStatus {
  key: string;
  /** As State's page prints it. */
  label: string;
  tone: VisaStatusTone;
  /** No change is expected after it, so nobody is reminded to look again. */
  final: boolean;
  /** What it means and what to do, for each kind of visa that has it. */
  iv?: Words;
  niv?: Words;
}

export const VISA_STATUSES = [
  {
    key: "receipt-pending",
    label: "Application Receipt Pending",
    tone: "wait",
    final: false,
    iv: {
      meaning: "Your DS-260 is in, and State hasn't looked at it yet.",
      next: "Embassies say to allow up to 20 business days from the day you submitted it.",
    },
    niv: {
      meaning: "Your DS-160 is in, and the embassy hasn't opened it yet.",
      next: "At some places it stays like this until your interview, so go on your day.",
    },
  },
  {
    key: "at-nvc",
    label: "At NVC",
    tone: "act",
    final: false,
    iv: {
      meaning: "The National Visa Center has your case. It hasn't gone to the embassy yet.",
      next: "Do the step in NVC's last message: the fees, the DS-260 or the documents. If all of it is accepted, wait for an interview date.",
    },
  },
  {
    key: "in-transit",
    label: "In Transit",
    tone: "wait",
    final: false,
    iv: {
      meaning: "By its name, your case has left the National Visa Center for the embassy. State publishes no definition of this one.",
      next: "Get ready for the interview and look again in a week.",
    },
  },
  {
    key: "ready",
    label: "Ready",
    tone: "act",
    final: false,
    iv: {
      meaning: "Your case is at the embassy or consulate, ready for the interview.",
      next: "Prepare the documents in your appointment letter and go on that day. If you have no date yet, wait for the notice.",
    },
  },
  {
    key: "received",
    label: "Application Received",
    tone: "act",
    final: false,
    niv: {
      meaning: "The embassy has opened your case. It's ready for your fingerprints, documents and interview.",
      next: "Go to your appointment. If you've already been, look again after two business days.",
    },
  },
  {
    key: "administrative-processing",
    label: "Administrative Processing",
    tone: "wait",
    final: false,
    iv: {
      meaning: "The officer needs a document from you or a check of their own before deciding.",
      next: "Send anything the officer asked for. The embassy writes to you if it needs more.",
    },
    niv: {
      meaning: "Either the officer needs more before deciding, or the visa is approved and not printed yet.",
      next: "Send anything the officer asked for. The embassy writes to you if it needs more.",
    },
  },
  {
    key: "refused",
    label: "Refused",
    tone: "act",
    final: false,
    iv: {
      meaning: "An officer refused the visa for now. A case held under 221(g), for a document or a check, shows this too.",
      next: "Read the paper the officer gave you. If it says 221(g), send what it asks for within one year, and the case can still be approved.",
    },
    niv: {
      meaning: "An officer refused the visa for now. A case held under 221(g), for a document or a check, shows this too.",
      next: "Read the paper the officer gave you. A 221(g) can still be approved. A 214(b) is a decision, and you'd apply again.",
    },
  },
  {
    key: "issued",
    label: "Issued",
    tone: "good",
    final: true,
    iv: {
      meaning: "Your visa is printed.",
      next: "It comes by mail or you pick it up, depending on the embassy. Check the name and dates on it before you travel.",
    },
    niv: {
      meaning: "Your visa is made and on its way out of the embassy.",
      next: "If your passport hasn't come after 10 working days, write to the embassy or consulate where you applied.",
    },
  },
  {
    key: "returned-to-nvc",
    label: "Returned to NVC",
    tone: "act",
    final: false,
    iv: {
      meaning: "The embassy sent your case back to the National Visa Center.",
      next: "Ask NVC why, through its public inquiry form.",
    },
  },
  {
    key: "transfer",
    label: "Transfer in Progress",
    tone: "wait",
    final: false,
    iv: {
      meaning: "Your case is moving to another embassy or consulate.",
      next: "Look again later. The new place has it once the status changes.",
    },
  },
  {
    key: "expiring",
    label: "Expiring Soon",
    tone: "act",
    final: false,
    iv: {
      meaning: "State heard nothing from you for over a year, so it canceled the case. It can still be brought back.",
      next: "Write to the embassy or consulate now. Say what kept you from acting that was beyond your control, and that you still want the visa. You have one year.",
    },
  },
  {
    key: "expired",
    label: "Expired",
    tone: "bad",
    final: true,
    iv: {
      meaning: "The year to bring the case back has passed, and State has destroyed its record.",
      next: "The person who petitioned for you has to file a new petition with USCIS.",
    },
  },
] as const satisfies readonly VisaStatus[];

export type VisaStatusKey = (typeof VISA_STATUSES)[number]["key"];

const LIST: readonly VisaStatus[] = VISA_STATUSES;

export const visaStatus = (key: string | null | undefined): VisaStatus | null => LIST.find((s) => s.key === key) ?? null;

/** What a status means and what to do, for one kind of visa; null where State's page never shows it for that kind. */
export const visaStatusWords = (key: string | null | undefined, kind: VisaKind): Words | null => visaStatus(key)?.[kind] ?? null;

/** Every status one kind of visa can show, in the order a case meets them. */
export const visaStatusesFor = (kind: VisaKind): VisaStatus[] => LIST.filter((s) => s[kind]);

const plain = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, " ").trim();

/**
 * The status State's words name, or null. The whole text has to be the status, give or take case, spaces and marks, so a
 * sentence that only mentions one ("your case isn't Ready") is never read as it.
 */
export function readVisaStatus(text: string | null | undefined): VisaStatusKey | null {
  const t = plain(text ?? "");
  if (!t) return null;
  return (LIST.find((s) => plain(s.label) === t)?.key as VisaStatusKey | undefined) ?? null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A day as State's result page writes it ("23-Dec-2026"), as YYYY-MM-DD; null for anything else or a day that isn't real. */
export function readVisaStatusDay(text: string | null | undefined): string | null {
  const m = /^\s*(\d{1,2})-([A-Za-z]{3})-(\d{4})\s*$/.exec(text ?? "");
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]!.toLowerCase()) + 1;
  if (month === 0) return null;
  const iso = `${m[3]}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** How long after a look the person is reminded to look again, while the status can still change. */
export const LOOK_AGAIN_DAYS = 7;
