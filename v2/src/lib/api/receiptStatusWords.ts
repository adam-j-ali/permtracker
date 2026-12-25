/**
 * The receipt lookup's shape in words, and the made-up answers a sandbox key gets. Pure: the registry shows the sample
 * as its example, and the sandbox gives the same one, so the docs and a test key can't disagree.
 */
import { EXAMPLE_ONLINE_RECEIPT, EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";

import type { ReadResult } from "./reads";

export interface ReceiptStatusAnswer {
  /** False when our sample hasn't checked the number, which says nothing about whether the case exists. */
  checked: boolean;
  form: string | null;
  /** USCIS's own words. */
  status: string | null;
  group: string | null;
  checkedOn: string | null;
  /** The day USCIS gives for the status, when we have it. */
  statusSince: string | null;
  /** The day we first saw the status, which can be later than USCIS's own. */
  firstSeenOn: string | null;
  receivedMonth: string | null;
  note: string;
  uscisUrl: string;
  /** The parts that couldn't be read this time, so a null there isn't "we don't have it". */
  unreadable: string[];
}

/** USCIS's own case status page, where the number is typed: an address with a number in it would be logged on the way. */
export const RECEIPT_STATUS_PAGE = "https://egov.uscis.gov/casestatus/landing.do";

export const lastSeenNote = (day: string) => `This is the last status we saw, on ${day}. USCIS's own page is the authority.`;

/** The answer for a number we haven't checked, whoever asks. */
export const UNCHECKED_RECEIPT: ReceiptStatusAnswer = {
  checked: false,
  form: null,
  status: null,
  group: null,
  checkedOn: null,
  statusSince: null,
  firstSeenOn: null,
  receivedMonth: null,
  note: "We haven't checked this one. USCIS's own page has its status.",
  uscisUrl: RECEIPT_STATUS_PAGE,
  unreadable: [],
};

/** The made-up case: its number is in a fiscal year USCIS hasn't reached. */
export const SAMPLE_RECEIPT_STATUS: ReceiptStatusAnswer = {
  checked: true,
  form: "I-485",
  status: "Case Was Received",
  group: "waiting",
  checkedOn: "2026-10-01",
  statusSince: "2026-04-14",
  firstSeenOn: "2026-04-20",
  receivedMonth: "2026-04",
  note: lastSeenNote("October 1, 2026"),
  uscisUrl: RECEIPT_STATUS_PAGE,
  unreadable: [],
};

export const SAMPLE_RECEIPT_META = {
  source: "PERM Tracker sandbox: fixed sample data for building and testing, not a real record",
  asOf: "2026-10-01",
  url: "https://permtracker.app/uscis-case-status",
};

/** A sandbox key's answer: one made-up case, one number we "haven't checked", and nothing about any other. */
export function sandboxReceiptStatus(receipt: string): ReadResult<ReceiptStatusAnswer> {
  if (receipt === EXAMPLE_RECEIPT) return { ok: true, data: SAMPLE_RECEIPT_STATUS, meta: SAMPLE_RECEIPT_META };
  if (receipt === EXAMPLE_ONLINE_RECEIPT) return { ok: true, data: UNCHECKED_RECEIPT, meta: { ...SAMPLE_RECEIPT_META, asOf: null } };
  return {
    ok: false,
    status: 404,
    code: "not_found",
    message: `The sandbox's sample receipts are ${EXAMPLE_RECEIPT}, a made-up case, and ${EXAMPLE_ONLINE_RECEIPT}, one we haven't checked. It never looks up a real number.`,
  };
}
