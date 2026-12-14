import "server-only";

import { parseCutoff } from "@/lib/perm";
import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { caughtUpNow } from "@/lib/consular/scheduling";
import { dolPwdQueue } from "@/lib/dolNow";
import { H1B_REGISTRATIONS, H1B_REGISTRATION_REVISED } from "@/lib/h1bLottery";
import { NIW } from "@/lib/niwTime";
import { O1 } from "@/lib/o1Visa";
import { officeTimes } from "@/lib/postedOffices";
import type { WaitMonth } from "@/lib/pwdNow";
import type { PwdLine } from "@/lib/pwdLine";
import {
  asylumTile,
  awaitingTile,
  bulletinTile,
  consulatesTile,
  courtsTile,
  dacaTile,
  eadTile,
  familyTile,
  h2bTile,
  i129Tile,
  i140Tile,
  i485Tile,
  lcaTile,
  lotteryTile,
  n400Tile,
  nvcTile,
  officesTile,
  permTile,
  postedTile,
  pwdTile,
  receiptsTile,
  timelinesTile,
  tpsTile,
  visaWaitTile,
  type GlanceTile,
  type Read,
} from "@/lib/programGlance";
import { softFail } from "@/lib/softRead";
import { BOARD_FORMS, formView } from "@/lib/uscisBoard";
import { pivotAwaiting } from "@/lib/uscisQuarterlyShape";
import { getNewestBulletin } from "./bulletin";
import { getConsularIndex } from "./consularPosts";
import { getEoirCourts } from "./eoirCourts";
import { getLcaSummary } from "./lcaCases";
import { getNvcWaitingList } from "./nvcWaitingList";
import type { ProcessingTimesSnapshot } from "./processingTimes";
import { getReportedSummary } from "./reportedSummary";
import { getPostedReadings } from "./uscisPosted";
import { getEbAwaitingVisa, getI485Offices, getUscisFormQuarter } from "./uscisQuarterly";
import { getSampleMonths } from "./uscisSample";
import { getVisaWaits } from "./visaWaits";

/**
 * Every program's one figure, for "Every program at a glance" on /perm-by-the-numbers, read with the reader each
 * program's own page uses (React-cached, so a page that reads one already pays nothing more) and picked out by
 * src/lib/programGlance.ts. Every read is soft: one that fails loses only its tile's figure, and the tile says so.
 *
 * The PERM board's own reads (the wage-request line, the PERM wait, DOL's processing-times table) come from the page,
 * which reads them already and fails its render without them.
 */

/** A read that can fail on its own: its value, or a recorded failure. */
async function soft<T>(label: string, read: () => Promise<T>): Promise<Read<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (e) {
    return softFail<Read<T>>(`programGlance.${label}`, { ok: false })(e);
  }
}

/** A read's value through a pure step, keeping a failure as one. */
const map = <T, U>(r: Read<T>, f: (value: T) => U): Read<U> => (r.ok ? { ok: true, value: f(r.value) } : r);

export interface GlanceGroups {
  /** The employment green card, in the order a case meets each step. */
  road: GlanceTile[];
  /** Every other road, after it. */
  other: GlanceTile[];
}

/** The PERM board's own reads, which the glance takes from the page. */
export interface BoardReads {
  pwdLine: PwdLine | null;
  permWait: WaitMonth | null;
  snapshot: ProcessingTimesSnapshot | null;
}

/**
 * Starts every program's read at once and hands back the step that makes the tiles from them and the board's own
 * reads: a page calls it before its own reads, so the two sets run together.
 */
export function getProgramGlance(): (page: BoardReads) => Promise<GlanceGroups> {
  const reads = readAll();
  return async (page) => groupsOf(await reads, page);
}

/** Every program's own read, started together. */
async function readAll() {
  const [quarter, niw, o1, bulletin, awaiting, offices, nvc, consular, waits, lca, courts, sample, reported] = await Promise.all([
    soft("uscisFormQuarter", getUscisFormQuarter),
    soft("niwPosted", () => getPostedReadings(NIW.posted.form, NIW.posted.subtype)),
    soft("o1Posted", () => getPostedReadings(O1.posted.form, O1.posted.subtype)),
    soft("newestBulletin", getNewestBulletin),
    soft("ebAwaitingVisa", getEbAwaitingVisa),
    soft("i485Offices", getI485Offices),
    soft("nvcWaitingList", getNvcWaitingList),
    soft("consularIndex", getConsularIndex),
    soft("visaWaits", getVisaWaits),
    soft("lcaSummary", getLcaSummary),
    soft("eoirCourts", getEoirCourts),
    soft("sampleMonths", getSampleMonths),
    soft("reportedSummary", getReportedSummary),
  ]);
  return { quarter, niw, o1, bulletin, awaiting, offices, nvc, consular, waits, lca, courts, sample, reported };
}

function groupsOf(
  { quarter, niw, o1, bulletin, awaiting, offices, nvc, consular, waits, lca, courts, sample, reported }: Awaited<ReturnType<typeof readAll>>,
  page: BoardReads,
): GlanceGroups {
  const awaitingTable = map(awaiting, (a) => {
    if (!a) return null;
    const t = pivotAwaiting(a.cells);
    return { asOf: a.asOf, total: t.cells.TOTAL?.TOTAL ?? null, india: t.cells.India?.TOTAL ?? null };
  });
  const i485Name = BOARD_FORMS.find((f) => f.form === "I-485")?.name ?? "I-485";
  const reached = map(sample, (doc) => {
    const r = doc ? formView(doc, "I-485", i485Name).reached : null;
    return doc && r ? { month: r.reached.month, asOf: doc.as_of } : null;
  });
  const newestBulletin = map(bulletin, (b) =>
    b
      ? {
          month: b.month,
          worldwide: parseCutoff(b.finalAction.EB2?.worldwide),
          india: parseCutoff(b.finalAction.EB2?.india),
        }
      : null,
  );
  const h2b = page.snapshot ? dolPwdQueue(page.snapshot, "H-2B") : null;

  const road = [
    pwdTile(page.pwdLine),
    permTile(page.permWait),
    i140Tile(quarter),
    postedTile(map(niw, (r) => officeTimes(r.readings, r.newest)), { id: "glance-niw", program: "NIW", claim: "USCIS's posted time for an NIW petition", href: "/niw-processing-time", label: "NIW processing time" }, NIW.premium.businessDays),
    bulletinTile(newestBulletin),
    awaitingTile(awaitingTable),
    i485Tile(quarter),
    eadTile(quarter),
    officesTile(map(offices, (d) => (d ? { quarterEnd: d.quarterEnd, offices: d.offices, total: d.total } : null))),
    nvcTile(nvc),
    consulatesTile(
      map(consular, (index) => caughtUpNow(index)),
      pauseActive() ? { since: CONSULAR_PAUSE.sinceLabel, checked: CONSULAR_PAUSE.checked } : null,
    ),
  ];
  const other = [
    lotteryTile(H1B_REGISTRATIONS[H1B_REGISTRATIONS.length - 1], H1B_REGISTRATION_REVISED),
    lcaTile(map(lca, (s) => (s ? { pending: s.pending, asOf: s.asOf } : null))),
    i129Tile(quarter),
    h2bTile(h2b ? { month: h2b.month ? h2b.month.slice(0, 7) : null, asOf: h2b.asOf } : null),
    postedTile(map(o1, (r) => officeTimes(r.readings, r.newest)), { id: "glance-o1", program: "O-1", claim: "USCIS's posted time for an O-1 petition", href: "/o1-visa-processing-time", label: "O-1 visa processing time" }, O1.premium.businessDays),
    visaWaitTile(map(waits, (w) => (w && w.readings.length ? { reading: w.readings[w.readings.length - 1]!, newest: w.newest } : null))),
    familyTile(quarter),
    asylumTile(quarter),
    courtsTile(map(courts, (d) => (d ? { asOf: d.as_of, pending: d.national.pending } : null))),
    tpsTile(quarter),
    dacaTile(quarter),
    n400Tile(quarter),
    receiptsTile(reached),
    timelinesTile(map(reported, (s) => (s ? { today: s.today, cases: s.headline.cases, greenCards30: s.headline.greenCards30 } : null))),
  ];
  return {
    road: road.filter((t): t is GlanceTile => t !== null),
    other: other.filter((t): t is GlanceTile => t !== null),
  };
}
