import "server-only";

import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { withoutCourtDetails } from "@convex/lib/courtHearings";
import { hasNoGreenCard, isCaseBasis, PERSONAL_ONLY_BASES, PERSONAL_ONLY_FIELDS, withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { GET as bulletinLine } from "@/app/api/bulletin-line/route";
import { GET as consularScheduling } from "@/app/api/consular-scheduling/route";
import { GET as myReceipts } from "@/app/api/my-receipts/route";
import { GET as planLine } from "@/app/api/plan/route";
import { GET as stepEstimates } from "@/app/api/step-estimates/route";
import { GET as uscisInquiry } from "@/app/api/uscis-inquiry/route";
import type { HomeFigures } from "@/components/greenCard/HomeFiguresProvider";
import { missFrom } from "@/components/tools/planner/assumptions";
import type { PostScheduling } from "@/hooks/useConsularScheduling";
import { inquiryAsks, stepInquiry, type PostedCutoffs, type StepInquiry } from "@/lib/caseInquiry";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { readHomeFigures } from "@/lib/db/homeFigures";
import { inquiryHref } from "@/lib/inquiryHref";
import type { MyReceiptsPayload } from "@/lib/myReceipts";
import { planQueryHref, type PlanAnswer } from "@/lib/planQuery";
import { softFail } from "@/lib/softRead";
import { SITE_URL } from "@/lib/constants/site";
import { stepFiguresQuery } from "@/lib/stepFiguresRequest";
import { easternDay } from "@/lib/time";
import { lineKeyOf, withVisaCurrent, type LineReading } from "@/lib/visaAvailability";

import { buildGreenCardHome, mainCaseOf, type HomeCaseInput, type HomeInput, type HomeReceiptInput } from "./build";
import { consulateAsk, lineAsk } from "./forecast";
import type { GreenCardHomeData } from "./home";

/**
 * "Your green card" for the assistant: where the person is on their road, when the step should end, what's next, their
 * place in line and the one thing to do now, from the builder and the figures their home page uses
 * (src/lib/greenCard/build.ts). Every case goes through `withoutPersonalOnlyDetails` first, so what the Privacy Policy
 * keeps for the person's own pages is never read here, and a road whose kind is one of those isn't answered at all. No
 * case or receipt number is in the answer. It reads, and changes nothing.
 */

/** The road picked for the home, or why the assistant has none to read. */
export type RoadForChat =
  | { kind: "case"; main: HomeCaseInput; every: HomeCaseInput[]; detailLeftOut: boolean }
  | { kind: "receipts" }
  | { kind: "private" }
  | { kind: "none" };

const ofGreenCard = (c: HomeCaseInput) => c.isSample !== true && (c.caseType ?? "green-card") === "green-card" && !hasNoGreenCard(c);
const isPrivate = (c: HomeCaseInput) => isCaseBasis(c.caseBasis) && PERSONAL_ONLY_BASES.has(c.caseBasis);
const forChat = (c: HomeCaseInput): HomeCaseInput => withoutPersonalOnlyDetails(withoutCourtDetails(c)) as HomeCaseInput;

/**
 * The case the home page's road is drawn from, as the assistant may read it. It's picked among the cases as saved, so
 * the assistant never answers for another case than the home shows; when that one is private, there's no answer.
 */
export function roadForChat(cases: readonly HomeCaseInput[], followsReceipts: boolean): RoadForChat {
  const own = cases.filter(ofGreenCard);
  const main = mainCaseOf(own);
  if (!main) return followsReceipts ? { kind: "receipts" } : { kind: "none" };
  if (isPrivate(main)) return { kind: "private" };
  return { kind: "case", main: forChat(main), every: cases.map(forChat), detailLeftOut: !!main.i485FieldOffice };
}

/** The home's answers in the shape the assistant reads: words and dates, no case or receipt number. */
export function homeWords(home: GreenCardHomeData) {
  return {
    ...(home.whose ? { case: home.whose.title } : {}),
    whereYouAre: home.now.stepName,
    daysAtThisStep: home.now.days,
    whenItShouldEnd: home.nowLine ?? null,
    next: home.next.map((n) => ({ step: n.label, when: n.window, ...(n.note ? { basis: n.note } : {}) })),
    placeInLine: (home.places ?? []).map((p) => ({ line: p.title, ahead: p.ahead ? `${p.ahead.figure} ${p.ahead.words}` : null, details: p.lines })),
    othersLikeYou: home.peers ? { line: home.peers.line, source: home.peers.source } : null,
    toDoNow: home.doNow?.label ?? null,
  };
}

/** One of the site's own routes, asked in this process: its body, or null when it couldn't be read (named in `unread`). */
async function ask<T>(what: string, get: (req: Request) => Promise<Response>, path: string, unread: Set<string>): Promise<T | null> {
  const res = await get(new Request(`http://localhost${path}`)).catch(softFail<Response | null>(`homeForChat.${what}`, null));
  if (res?.ok) return (await res.json()) as T;
  unread.add(what);
  return null;
}

const planOf = (server: HomeFigures): HomeInput["plan"] =>
  server.plan
    ? { figures: { ...server.plan.figures, missMonthsAt: missFrom(server.plan.check) }, asOf: server.plan.asOf ?? {}, family: server.plan.family ?? null }
    : null;

const PAGE = `${SITE_URL}/dashboard`;

/** What the person's home page answers, for the assistant. */
export async function readHomeForChat(token: string): Promise<Record<string, unknown>> {
  const today = easternDay();
  const [saved, list] = await Promise.all([fetchQuery(api.cases.list, {}, { token }), fetchQuery(api.caseReceipts.mine, {}, { token })]);
  const followed = list?.followed ?? [];
  const road = roadForChat(saved as unknown as HomeCaseInput[], followed.length > 0);
  if (road.kind === "private") {
    return { page: PAGE, note: "The details of this road are kept for the person's own pages, so they can't be read here. Say so, and link the home page." };
  }
  if (road.kind === "none") {
    return { page: PAGE, note: "No green card case or receipt of their own is saved yet. Offer to add one by its case or receipt number on the home page." };
  }

  const main = road.kind === "case" ? road.main : null;
  const unread = new Set<string>();
  const held = main ? (list?.receipts ?? []).filter((r) => r.caseId === main._id && !(PERSONAL_ONLY_FIELDS as readonly string[]).includes(r.field)) : [];
  const line = main ? lineAsk(main) : null;
  const lineHref = line ? planQueryHref({ line }) : null;
  const post = main ? consulateAsk(main) : null;
  const visaKey = main ? lineKeyOf(main) : null;
  const [visaSet, visaCategory, visaCountry] = visaKey ? visaKey.split("|") : [];
  const asked = stepFiguresQuery(null, main?.caseBasis);
  const inquiry = main ? inquiryAsks(main as unknown as Parameters<typeof inquiryAsks>[0], today) : [];
  const [server, figures, steps, lineAhead, scheduling, visa, inquiries] = await Promise.all([
    readHomeFigures(),
    held.length + followed.length > 0 ? ask<MyReceiptsPayload>("the receipts' last statuses", myReceipts, "/api/my-receipts", unread) : null,
    ask<StepFiguresPayload>("USCIS's posted times", stepEstimates, `/api/step-estimates${asked.basis ? `?basis=${asked.basis}` : ""}`, unread),
    lineHref ? ask<PlanAnswer>("the green card line", planLine, lineHref, unread) : null,
    post ? ask<PostScheduling>("the consulate's scheduling", consularScheduling, `/api/consular-scheduling?post=${encodeURIComponent(post.post)}`, unread) : null,
    visaKey ? ask<LineReading>("the visa bulletin", bulletinLine, `/api/bulletin-line?set=${visaSet}&category=${visaCategory}&country=${visaCountry}`, unread) : null,
    Promise.all(
      inquiry.map(async (a): Promise<StepInquiry | null> => {
        const got = await ask<PostedCutoffs>("USCIS's cutoff for asking", uscisInquiry, inquiryHref(a), unread);
        return stepInquiry(a, got ?? "unreadable", today);
      }),
    ),
  ]);
  if (!server.corpus) unread.add("DOL's line");
  if (!server.plan) unread.add("the planner's figures");

  const receipts: HomeReceiptInput[] = main
    ? held.map((r) => ({ receipt: r.receipt, form: r.form, watch: r.watch, caseId: r.caseId, field: r.field }))
    : followed.map((f) => ({ receipt: f.receipt, form: figures?.figures[f.receipt]?.form ?? "USCIS", watch: f.watch }));
  const home = buildGreenCardHome({
    cases: main ? [visa ? withVisaCurrent(main, visa) : main] : [],
    allCases: road.kind === "case" ? road.every : [],
    receipts,
    figures: figures?.figures ?? {},
    stepFigures: steps,
    alerts: [],
    corpus: server.corpus,
    plan: planOf(server),
    line: lineAhead?.line ?? null,
    consulate: post && scheduling ? { name: scheduling.name, readings: scheduling.readings[post.kind] ?? [], pausedSince: scheduling.pausedSince } : null,
    inquiries: inquiries.filter((s): s is StepInquiry => s !== null),
    today,
  });
  if (!home || home.road.length === 0) return { page: PAGE, note: "Nothing saved draws a road yet. Link the home page, where a case or receipt number can be added." };
  return {
    source: "Their home page on PERM Tracker",
    asOf: today,
    page: PAGE,
    data: homeWords(home),
    ...(road.kind === "case" && road.detailLeftOut
      ? { note: "The home page also counts a detail of the case that isn't read here, so its dates can differ a little. If they do, the home page's are the ones to go by." }
      : {}),
    ...(unread.size > 0 ? { couldNotBeRead: [...unread] } : {}),
  };
}
