import { describe, expect, it } from "vitest";

import { calculateAutoStatus } from "@convex/lib/perm/statusCalculation";
import { caseRoadView, nowStepLabel, ownRoadNameOf, restingLabel } from "@/lib/caseRoadView";
import { postedStanding } from "@/lib/caseStepEstimates";
import { buildStepFigures, h4StayPostedTime } from "@/lib/caseStepFigures";
import { myCaseRoad } from "@/lib/myCase/road";
import type { PostedRow, UscisPosted } from "@/lib/uscisPosted";

/** A child's or spouse's H-4 with no work permit: the I-539 alone, never the I-765's steps. */
const stay = (f: Record<string, unknown> = {}) => ({ caseBasis: "h4" as const, h4StatusOnly: true, householdRole: "child", caseStatus: "i485", ...f });
const states = (f: Record<string, unknown>) => caseRoadView(stay(f) as never).map((s) => `${s.id} ${s.state}`);

const row = (subtype: string, posted: number, office: string): PostedRow =>
  ({ form: "I-539", subtype, office, posted, postedText: null, requestDate: null, label: null, officeLabel: office });

describe("an H-4 status case", () => {
  it("walks the I-539 and nothing of the work permit's", () => {
    expect(states({})).toEqual(["h4StayFiled now", "h4StayDecision ahead"]);
    expect(states({ i539ReceiptNumber: "IOE0000000003" })).toEqual(["h4StayFiled done", "h4StayDecision now"]);
    expect(states({ i539FilingDate: "2026-10-01", i539ApprovalDate: "2026-12-01" })).toEqual(["h4StayFiled done", "h4StayDecision done"]);
    const denied = { i539FilingDate: "2026-10-01", i539DenialDate: "2026-12-01" };
    expect(states(denied)[1]).toBe("h4StayDecision stopped");
    expect(states({ ...denied, i539ApprovalDate: "2026-12-10" })[1]).toBe("h4StayDecision done");
    expect(restingLabel(stay(denied) as never)).toBe("I-539 denied");
    expect(restingLabel(stay({ i539ApprovalDate: "2026-12-10" }) as never)).toBe("H-4 status approved");
    expect(nowStepLabel(stay({ i539FilingDate: "2026-10-01" }) as never)).toBe("Now: I-539 decision");
  });

  it("leaves a work permit's case as it was, I-539 or not", () => {
    const ead = { caseBasis: "h4", i539FilingDate: "2026-10-01" };
    expect(caseRoadView(ead as never).map((s) => s.id)).toEqual(["h4Filed", "h4Decision", "h4Card", "h4Renewal"]);
    expect(ownRoadNameOf(ead)).toBe("H-4 work permit");
    expect(ownRoadNameOf(stay())).toBe("H-4 status");
  });

  it("shows a request for evidence and its due day beside the decision", () => {
    const step = caseRoadView(stay({ i539FilingDate: "2026-10-01", i539RfeDate: "2026-11-02", i539RfeDueDate: "2026-12-05" }) as never)[1]!;
    expect(step.events).toEqual([
      { label: "Evidence asked for", date: "2026-11-02" },
      { label: "Answer due", date: "2026-12-05" },
    ]);
  });

  it("takes its stage from the I-539", () => {
    expect(calculateAutoStatus(stay() as never)).toEqual({ caseStatus: "i485", progressStatus: "working" });
    expect(calculateAutoStatus(stay({ i539FilingDate: "2026-10-01" }) as never).progressStatus).toBe("filed");
    expect(calculateAutoStatus(stay({ i539ApprovalDate: "2026-12-01" }) as never).progressStatus).toBe("approved");
  });

  it("asks for the I-539's receipt and day in the child's name, and never what a work permit rests on", () => {
    const road = myCaseRoad(stay() as never);
    expect(road.steps.map((s) => s.key)).toEqual(["h4StayFiled", "h4StayDecision"]);
    expect(road.about.map((f) => f.field)).not.toContain("h4Basis");
    expect(road.ask).toMatchObject({ field: "i539ReceiptNumber", question: "What's your child's I-539 receipt number?" });
    const next = myCaseRoad(stay({ i539ReceiptNumber: "IOE0000000003" }) as never);
    expect(next.ask).toMatchObject({ field: "i539FilingDate", question: "When was your child's I-539 filed?" });
  });
});

describe("its wait", () => {
  const posted = {
    published: "2026-12-18",
    newest: [row("139B-H", 2.5, "A"), row("139B-H", 7, "B"), row("139A-H", 5, "A"), row("139BC-H", 4, "A"), row("139B-F", 19, "A")],
  } as unknown as UscisPosted;

  it("spans USCIS's H-4 rows on the I-539 and no other status's, with the day USCIS posted them", () => {
    expect(h4StayPostedTime(posted, "2026-12-23")).toMatchObject({ min: 2.5, max: 7, postedOn: "2026-12-18" });
    expect(h4StayPostedTime({ ...posted, newest: [row("139B-F", 19, "A")] } as UscisPosted, "2026-12-23")).toBeNull();
    expect(h4StayPostedTime(null, "2026-12-23")).toBeNull();
  });

  it("counts from the I-539's own day until it's decided", () => {
    const figures = buildStepFigures({ posted, sample: null, summary: null, today: "2026-12-23" });
    const c = stay({ i539FilingDate: "2026-12-01" });
    expect(postedStanding("h4Stay", figures, c as never, "2026-12-23")).toMatchObject({ days: 22, time: { min: 2.5, max: 7 } });
    expect(postedStanding("h4Stay", figures, stay({ i539FilingDate: "2026-12-01", i539DenialDate: "2026-12-20" }) as never, "2026-12-23")).toBeNull();
  });
});
