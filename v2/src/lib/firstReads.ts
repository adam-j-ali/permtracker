/**
 * A signed-in page's first-screen queries, read on its server so the person's own figures are in the first HTML
 * instead of waiting for the scripts, the socket and the sign-in (useFirstQuery takes them, then listens as ever).
 * The page holding them is rendered for this request alone (dynamic = "force-dynamic") and answered private,
 * no-store: what's read here is one person's.
 */
import "server-only";

import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { getFunctionName, type FunctionReference } from "convex/server";

import { api } from "@convex/_generated/api";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { easternDay } from "@/lib/time";
import { readStepFigures } from "@/lib/db/stepFigures";
import { stepFiguresRequest } from "@/lib/stepFiguresRequest";
import { homeStepAsk, stepAskQuery, stepFiguresKey } from "@/lib/greenCard/stepAsk";
import { readBulletinLine } from "@/lib/db/bulletinReading";
import { needsStepFigures } from "@/lib/caseRoadView";
import { lineKeyOf, lineReadKey } from "@/lib/visaAvailability";
import type { LineChartSet } from "@/lib/bulletinLineHistory";
import type { CountryKey } from "@/lib/perm";
import { firstReadKey, type FirstReads } from "@/lib/firstReadKey";
import { sideOf, type Side } from "@/lib/audience";
import { DRAWN, type Shape } from "@/lib/firstReadFields";
import { softFail } from "@/lib/softRead";

/** Past this the page is left to the browser's own queries, so a slow read never holds the page back. */
const DEADLINE_MS = 800;
/** The public figures beside a waiting person's own reads get their own, shorter wait. */
const STEP_DEADLINE_MS = 400;
/** A longer answer (a firm with hundreds of cases) would weigh the document more than it saves: the browser asks. */
export const MOST_CHARS = 40_000;
/** `value` cut to what `shape` names (lib/firstReadFields.ts). */
function cut(shape: Shape, value: unknown): unknown {
  if (shape === "set") return value ? "set" : value;
  if (shape === "all" || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => cut(shape, v));
  return Object.fromEntries(Object.entries(value).flatMap(([field, v]) => (field in shape ? [[field, cut(shape[field]!, v)]] : [])));
}

type Me = { _id?: string } | null | undefined;
type Profile = (Parameters<typeof sideOf>[0] & { privacyModeEnabled?: boolean }) | null | undefined;
type Queries = readonly FunctionReference<"query">[];

/** Who's asking, which side they're on, and the answers to that side's queries, by name. */
async function ownSide(person: Queries, queries: Readonly<Record<Side, Queries>>, going: ReadonlyMap<string, Promise<unknown>>) {
  const answersTo = (qs: Queries) => Promise.all(qs.map(async (q) => [getFunctionName(q), await going.get(getFunctionName(q))] as const));
  const who = await answersTo(person);
  const [me, profile] = who.map(([, value]) => value) as [Me, Profile];
  const side = sideOf(profile);
  return { me, profile, side, answers: new Map([...who, ...(await answersTo(queries[side]))]) };
}

/** `args` names the arguments of a query that takes any (a case's page asks for its one case). */
export async function readFirstScreen(queries: Readonly<Record<Side, Queries>>, args: Readonly<Record<string, Record<string, string>>> = {}): Promise<FirstReads | null> {
  try {
    // A move inside the app has these already, live: only a loaded document reads them.
    if ((await headers()).get("sec-fetch-dest") !== "document") return null;
    const token = await convexAuthNextjsToken();
    if (!token) return null;
    // Both sides' queries are asked at once, since which side the person is on is only known from the answer; only their
    // own side's are waited for, so a slow or failed one of the other side costs nothing.
    const person = [api.users.currentUser, api.users.currentUserProfile];
    const asked = new Map([...person, ...queries.managing, ...queries.waiting].map((q) => [getFunctionName(q), q]));
    const going = new Map([...asked].map(([name, q]) => [name, fetchQuery(q, args[name] ?? {}, { token })]));
    void Promise.allSettled(going.values());
    const own = await Promise.race([ownSide(person, queries, going), new Promise<null>((resolve) => setTimeout(resolve, DEADLINE_MS, null))]);
    // A session that ended answers every query empty, which would read as an account with nothing in it. With the
    // account's screen mask on, a browser that hasn't learned of it yet would paint the details bare: it asks itself.
    const owner = own?.me?._id;
    if (!own || !owner || own.profile?.privacyModeEnabled) return null;
    const { side, answers } = own;
    const kept = [...answers].map(([name, value]) => {
      const shape = DRAWN[side][name];
      if (shape === undefined) throw new Error(`${name} has no entry in DRAWN.${side}`);
      return [firstReadKey(name, args[name]), cut(shape, value)] as const;
    });
    const reads = Object.fromEntries(kept.filter(([, v]) => (JSON.stringify(v)?.length ?? 0) <= MOST_CHARS));
    const figures = side === "waiting" ? await Promise.all([homeFigures(answers), caseFigures(answers)]) : [];
    return { owner, day: easternDay(), values: Object.assign(reads, ...figures) };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[first reads]", error instanceof Error ? error.message : error);
    return null;
  }
}

/** A public figure read beside a person's own: one that fails or runs long costs itself alone, and the browser asks. */
async function beside(key: string, read: () => Promise<object | null>): Promise<Record<string, unknown>> {
  const value = await Promise.race([
    read().catch(softFail("first-reads.figures", null)),
    new Promise<null>((resolve) => setTimeout(resolve, STEP_DEADLINE_MS, null)),
  ]);
  return value ? { [key]: value } : {};
}

/** /api/step-estimates's own read for the request a page sends (useStepFigures), under the key it looks for. */
function stepFigures(query: string): Promise<Record<string, unknown>> {
  const [office, basis, form, visa] = ["office", "basis", "form", "class"].map((name) => new URLSearchParams(query).get(name));
  return beside(stepFiguresKey(query), () => readStepFigures(stepFiguresRequest({ office, basis, form, class: visa })));
}

/** The figures the waiting home dates its pending steps with, when its cases or its receipts wait on one. */
async function homeFigures(answers: ReadonlyMap<string, unknown>): Promise<Record<string, unknown>> {
  if (!answers.has(getFunctionName(api.cases.list))) return {};
  const cases = answers.get(getFunctionName(api.cases.list)) as Parameters<typeof homeStepAsk>[0];
  const list = answers.get(getFunctionName(api.caseReceipts.mine)) as { receipts: { form: string }[] } | null | undefined;
  const ask = homeStepAsk(cases?.filter((c) => !hasNoGreenCard(c)), list?.receipts.map((r) => r.form) ?? []);
  return ask.timed ? stepFigures(ask.query) : {};
}

/** A case page's own: the figures its estimate is dated with, and the visa bulletin line the case stands in. */
async function caseFigures(answers: ReadonlyMap<string, unknown>): Promise<Record<string, unknown>> {
  const c = answers.get(getFunctionName(api.cases.get)) as (Record<string, unknown> & { isSample?: boolean }) | null | undefined;
  if (!c || c.isSample) return {};
  const line = lineKeyOf(c);
  const [set, category, country] = (line ?? "").split("|");
  const office = typeof c.i485FieldOffice === "string" ? c.i485FieldOffice : null;
  const read = await Promise.all([
    needsStepFigures(c) ? stepFigures(stepAskQuery(office, c.caseBasis ?? null, c as Parameters<typeof stepAskQuery>[2])) : {},
    line
      ? beside(lineReadKey(line), async () => {
          const { held: _held, ...reading } = await readBulletinLine(set as LineChartSet, category!, country as CountryKey);
          return reading.line ? reading : null;
        })
      : {},
  ]);
  return Object.assign({}, ...read);
}
