import "server-only";

import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { lineName } from "@convex/lib/bulletinLineNames";
import { withoutCourtDetails } from "@convex/lib/courtHearings";
import { longDate, monthYear } from "@convex/lib/months";
import { greenCardPathOf } from "@convex/lib/perm";
import { i539AnswerDue } from "@convex/lib/i539";
import { eta9089Filed, i485Filed } from "@convex/lib/perm/filed";
import { caseRoadView } from "@convex/lib/road/caseRoadView";
import { bulletinLineOf, hasNoGreenCard, isCaseBasis, isFamilyBased, PERSONAL_ONLY_BASES, PERSONAL_ONLY_FIELDS, petitionFormOf, withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { requestsLeft } from "@convex/lib/perm/openRequests";
import { REQUEST_NOTICE_NAMES, requestNoticeOf, rfeFormOf, rfeFormWords, type RfeEntryForm } from "@convex/lib/perm/rfeForms";
import { GET as bulletinLine } from "@/app/api/bulletin-line/route";
import { GET as consularScheduling } from "@/app/api/consular-scheduling/route";
import { GET as myReceipts } from "@/app/api/my-receipts/route";
import { GET as nvcTimes } from "@/app/api/nvc-times/route";
import { GET as planLine } from "@/app/api/plan/route";
import { GET as stepEstimates } from "@/app/api/step-estimates/route";
import { GET as uscisInquiry } from "@/app/api/uscis-inquiry/route";
import type { HomeFigures } from "@/components/greenCard/HomeFiguresProvider";
import { missFrom } from "@/lib/bulletinCheck";
import type { PostScheduling } from "@/hooks/useConsularScheduling";
import { inquiryAsks, stepInquiry, type PostedCutoffs, type StepInquiry } from "@/lib/caseInquiry";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { readHomeFigures } from "@/lib/db/homeFigures";
import type { NvcReading } from "@/lib/nvcTimes";
import { nvcWaitOf } from "@/lib/nvcOwnDay";
import { unseenRequestLine } from "@/lib/ai/ownRequests";
import { bulletinsOf } from "@/lib/bulletinLineHistory";
import { inquiryHref } from "@/lib/inquiryHref";
import type { MyReceiptsPayload } from "@/lib/myReceipts";
import { casePriorityDate, estimatePriorityDate, type ChartKind } from "@/lib/perm";
import { planQueryHref, type PlanAnswer } from "@/lib/planQuery";
import { rangeText } from "@/lib/greenCardLine";
import { recruitmentAnswer } from "@/lib/recruitment/answer";
import { softFail } from "@/lib/softRead";
import { SITE_URL } from "@/lib/constants/site";
import { stepFiguresQuery } from "@/lib/stepFiguresRequest";
import { easternDay } from "@/lib/time";
import { bulletinSentence, chartsOf, i485FilingSentence, lineKeyOf, withVisaCurrent, type LineReading } from "@/lib/visaAvailability";

import { buildGreenCardHome, mainCaseOf, type HomeCaseInput, type HomeInput, type HomeReceiptInput } from "./build";
import { deadlineLine, inDays, roadDeadlines, type DoNowCase } from "./doNow";
import { consulateAsk, lineAsk } from "./forecast";
import { answerSaid } from "./answer";
import { placeWords, type GreenCardHomeData } from "./home";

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

interface SavedRequest {
  notice?: string | null;
  form?: RfeEntryForm | null;
  responseDueDate?: string | null;
  responseSubmittedDate?: string | null;
}

/** What USCIS sent, opening a sentence. */
function sentName(e: SavedRequest): string {
  const notice = requestNoticeOf(e);
  return notice ? `N${REQUEST_NOTICE_NAMES[notice].slice(1)}` : "Request for evidence";
}

/**
 * What the case holds of a request for evidence, in the words an answer about "how long do I have" opens with: the
 * letter's own last day while one is open, or that none is saved.
 */
export function requestWords(c: HomeCaseInput, today: string): string {
  const entries = (c as { rfeEntries?: readonly SavedRequest[] | null }).rfeEntries ?? [];
  // The person's own I-539 keeps its request apart from the case's (convex/lib/i539.ts).
  const own = i539AnswerDue(c as never);
  if (own && own >= today && !requestsLeft(c, [...entries]).some((e) => !e.responseSubmittedDate)) {
    return `Request for evidence on file: your I-539, answer by ${longDate(own) ?? own}, ${inDays(own, today)}. The day on the letter is the one that counts.`;
  }
  if (entries.length === 0) {
    // A saved reading of their USCIS account can hold one, and it isn't read here: the case page shows it with its day.
    return "No request for evidence was typed on this case. One seen in a saved copy of their USCIS account isn't read here: if so, their case page shows it with the last day to answer, so say to look there. If a letter came, it names the last day: offer to add it, then give the general rule.";
  }
  // Without one its form's decision ended (convex/lib/perm/openRequests.ts).
  const left = requestsLeft(c, [...entries]);
  const ahead = left
    .filter((e) => !e.responseSubmittedDate && !!e.responseDueDate && e.responseDueDate >= today)
    .sort((x, y) => x.responseDueDate!.localeCompare(y.responseDueDate!))
    .map((e) => `${sentName(e)} on file: your ${rfeFormWords(rfeFormOf(e), petitionFormOf(c as never))}, answer by ${longDate(e.responseDueDate) ?? e.responseDueDate}, ${inDays(e.responseDueDate!, today)}.`);
  if (ahead.length > 0) return `${ahead.join(" ")} The day on the letter is the one that counts.`;
  const open = left.filter((e) => !e.responseSubmittedDate);
  if (open.some((e) => !e.responseDueDate)) return "This case holds a request with no answer saved, and its last day isn't saved: the letter names it.";
  const late = open.map((e) => e.responseDueDate!).sort().at(-1);
  if (late) return `This case holds a request with no answer saved, and its last day, ${longDate(late) ?? late}, has passed. If it was answered, that day can be added.`;
  const answered = entries.map((e) => e.responseSubmittedDate ?? "").sort().at(-1);
  if (!answered) return "This case holds a request with no answer saved, and nothing is due on it: USCIS has decided that form since.";
  return `This case's request was answered on ${longDate(answered) ?? answered}. No other is saved.`;
}

/** When the PERM can be filed, as the case page answers it (lib/recruitment/answer.ts), or null once it's in, or on a road without one. */
export function permFilingWords(c: HomeCaseInput, today: string): string | null {
  const perm = caseRoadView(c as never).find((s) => s.id === "perm");
  if (!perm || perm.state === "done" || eta9089Filed(c as never)) return null;
  const { line, notes } = recruitmentAnswer({ ...c }, today);
  return [line, ...notes].join(" ");
}

/** The home's answers in the shape the assistant reads: words and dates, no case or receipt number. */
export function homeWords(home: GreenCardHomeData) {
  return {
    ...(home.whose ? { case: home.whose.title } : {}),
    whereYouAre: home.now.stepName === null ? "not known: no step of a green card road is saved" : home.now.stopped ? `the case stopped at ${home.now.stepName}` : home.now.stepName,
    daysAtThisStep: home.now.days,
    whenItShouldEnd: answerSaid(home),
    next: home.next.map((n) => ({ step: n.label, when: n.window, ...(n.note ? { basis: n.note } : {}) })),
    placeInLine: (home.places ?? []).map((p) => ({ line: p.title, ahead: p.ahead ? `${p.ahead.figure} ${p.ahead.words}` : null, details: placeWords(p) })),
    othersLikeYou: home.peers ? { line: home.peers.line, source: home.peers.source } : null,
    toDoNow: home.doNow?.label ?? null,
  };
}

/** An immediate relative of a US citizen: no yearly limit, so no priority date to wait for (INA 201(b)(2)(A)(i)). */
const immediateRelative = (c: HomeCaseInput): boolean =>
  isFamilyBased(c as never) && (c as { familyCategory?: string | null }).familyCategory === "IR";

/**
 * The home's answers, opening with what decides the case next as a ready sentence. A filed I-485 can't be approved
 * before its priority date is current, so until it's known to be, the times that don't count that wait (USCIS's posted
 * ones, how long others took) are left out: read beside it, they were given as the person's own.
 */
export function withWhatDecides(words: ReturnType<typeof homeWords>, c: HomeCaseInput, priority: Record<string, unknown> | null) {
  const next = (what: string, then: string) => ({ whatDecidesThisCaseNext: `What decides this case next: ${what}. ${then}` });
  if (!i485Filed(c as never)) return { ...next(words.whereYouAre, words.whenItShouldEnd ?? "No honest date can be given for it yet."), ...words };
  if (immediateRelative(c)) {
    return {
      ...next("USCIS's review of the I-485", `An immediate relative of a US citizen doesn't wait for a priority date.${words.whenItShouldEnd ? ` ${words.whenItShouldEnd}` : ""}`),
      ...words,
    };
  }
  if (priority?.currentForApproval === true) {
    return {
      ...next("USCIS's review of the I-485", `Its priority date, ${priority.yours}, is current, so USCIS can approve it.${words.whenItShouldEnd ? ` ${words.whenItShouldEnd}` : ""}`),
      ...words,
    };
  }
  const why = !priority
    ? "USCIS can't approve the I-485 until its priority date is current, and no priority date is saved on this case."
    : priority.currentForApproval === false
      ? `USCIS can't approve the I-485 until that date is current, and it isn't yet: it's ${priority.yours}, and the ${priority.bulletin} visa bulletin's Final Action cutoff for ${priority.line} is ${priority.finalActionCutoff}.`
      : `USCIS can't approve the I-485 until that date is current. It's ${priority.yours}, and whether it's current can't be said: ${priority.missing}`;
  return {
    ...next("its priority date", `${why} USCIS's processing times are every office's and don't count that wait, so they aren't this case's.`),
    ...words,
    whenItShouldEnd: null,
    next: words.next.map(({ step }) => ({ step })),
    othersLikeYou: null,
  };
}

/**
 * The case's priority date against the newest bulletin's two charts, in words: what "is my priority date current?" and
 * "who's ahead of me?" are answered from. Null when the case holds no priority date or waits for none; without a category or a country of
 * birth, or a bulletin that could be read, it says which is missing instead of a verdict. `people` is the count ahead, when
 * the line's model has one.
 */
export function priorityDateWords(c: HomeCaseInput, reading: LineReading | null, today: string, people: PlanAnswer["line"] = null): Record<string, unknown> | null {
  const f = c as unknown as Parameters<typeof bulletinLineOf>[0] & Parameters<typeof casePriorityDate>[0];
  const own = casePriorityDate(f);
  if (!own || immediateRelative(c)) return null;
  const yours = longDate(own.date) ?? own.date;
  const line = bulletinLineOf(f);
  if (!line) return { yours, missing: "The case doesn't hold both the green card category and the country of birth, so its line in the visa bulletin isn't known." };
  const name = lineName(line.category, line.country);
  if (!reading?.line) return { yours, line: name, missing: "The visa bulletin couldn't be read just now." };
  const bulletins = bulletinsOf(reading.line);
  const read = (chart: ChartKind) => estimatePriorityDate({ priorityDate: own.date, category: line.category, country: line.country, chart, bulletins });
  const [finalAction, datesForFiling] = [read("finalAction"), read("datesForFiling")];
  if (!finalAction.latest || !finalAction.asOfBulletin) return { yours, line: name, missing: "The newest visa bulletin prints no date for this line." };
  const said = ({ latest }: typeof finalAction) =>
    !latest ? null : latest.kind === "date" ? longDate(latest.iso) : latest.kind === "current" ? "Current (everyone)" : "Unavailable (no one)";
  const month = monthYear(finalAction.asOfBulletin) ?? finalAction.asOfBulletin;
  const path = greenCardPathOf(c as never);
  const current = { finalAction: finalAction.isCurrent, datesForFiling: datesForFiling.isCurrent };
  const charts = chartsOf(reading);
  return {
    yours,
    line: name,
    bulletin: month,
    finalActionCutoff: said(finalAction),
    currentForApproval: current.finalAction,
    datesForFilingCutoff: said(datesForFiling),
    currentForFiling: current.datesForFiling,
    whatItMeans:
      bulletinSentence({ path: path ?? undefined, i485Filed: i485Filed(c as never), month, current }) ??
      i485FilingSentence({ bulletins, charts, category: line.category, country: line.country, priorityDate: own.date, today, pathPicked: !!path }),
    ...(current.finalAction ? { whoIsAhead: `Nobody: ${yours} is current in the ${month} bulletin's Final Action chart, so this case no longer waits for a visa number.` } : { whoIsAhead: `Everyone in ${name} whose priority date is earlier than ${yours}, those after the cutoff included.${people ? ` That's ${rangeText(people.peopleAhead.low, people.peopleAhead.high)} people, families counted, worked out from what USCIS and the State Department publish.` : ""}` }),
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
    const note = "The details of this road are kept for the person's own pages, so they can't be read here. Say so, and link the home page.";
    return { page: PAGE, note: [note, unseenRequestLine()].filter(Boolean).join(" ") };
  }
  if (road.kind === "none") {
    const shared = await fetchQuery(api.clientCaseLinks.sharedWithMe, {}, { token });
    const sharedNote =
      shared.length > 0
        ? `${shared.length === 1 ? "A case is" : `${shared.length} cases are`} shared with them (${shared.map((c) => `${c.title}, by ${c.sharedBy}`).join("; ")}): read ${shared.length === 1 ? "it" : "them"} with sharedCases.`
        : null;
    return { page: PAGE, note: ["No green card case or receipt of their own is saved yet. Offer to add one by its case or receipt number on the home page.", sharedNote].filter(Boolean).join(" ") };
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
  const [server, figures, steps, lineAhead, scheduling, nvc, visa, inquiries] = await Promise.all([
    readHomeFigures(),
    held.length + followed.length > 0 ? ask<MyReceiptsPayload>("the receipts' last statuses", myReceipts, "/api/my-receipts", unread) : null,
    ask<StepFiguresPayload>("USCIS's posted times", stepEstimates, `/api/step-estimates${asked.basis ? `?basis=${asked.basis}` : ""}`, unread),
    lineHref ? ask<PlanAnswer>("the green card line", planLine, lineHref, unread) : null,
    post ? ask<PostScheduling>("the consulate's scheduling", consularScheduling, `/api/consular-scheduling?post=${encodeURIComponent(post.post)}`, unread) : null,
    main && nvcWaitOf(main, today) ? ask<{ readings: NvcReading[] }>("the National Visa Center's dates", nvcTimes, "/api/nvc-times", unread) : null,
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
    cases: main ? [withVisaCurrent(main, visa, today)] : [],
    allCases: road.kind === "case" ? road.every : [],
    receipts,
    figures: figures?.figures ?? {},
    stepFigures: steps,
    alerts: [],
    corpus: server.corpus,
    plan: planOf(server),
    line: lineAhead?.line ?? null,
    consulate: post && scheduling ? { name: scheduling.name, readings: scheduling.readings[post.kind] ?? [], pausedSince: scheduling.pausedSince } : null,
    nvc: nvc?.readings ?? null,
    inquiries: inquiries.filter((s): s is StepInquiry => s !== null),
    partial: true,
    today,
  });
  if (!home || home.road.length === 0) return { page: PAGE, note: "Nothing saved draws a road yet. Link the home page, where a case or receipt number can be added." };
  const priority = main ? priorityDateWords(main, visa, today, lineAhead?.line ?? null) : null;
  return {
    source: "Their home page on PERM Tracker",
    asOf: today,
    page: PAGE,
    data: {
      ...(main ? { requestForEvidence: requestWords(main, today), whenThePermCanBeFiled: permFilingWords(main, today) } : {}),
      ...(main ? withWhatDecides(homeWords(home), main, priority) : homeWords(home)),
      ...(main
        ? {
            priorityDate: priority,
            // Every dated thing still to do, the letter's own day for a request for evidence among them.
            deadlines: roadDeadlines(main as unknown as DoNowCase, today).map((d) => deadlineLine(d, today)),
          }
        : {}),
    },
    ...(road.kind === "case" && road.detailLeftOut
      ? { note: "The home page also counts a detail of the case that isn't read here, so its dates can differ a little. If they do, the home page's are the ones to go by." }
      : {}),
    ...(unread.size > 0 ? { couldNotBeRead: [...unread] } : {}),
  };
}
