import { describe, expect, it } from "vitest";

import { checkJobChange, type Finding, type FindingKey, type JobChangeInput } from "./jobChange";
import { JOB_CHANGE_RULES, GRACE_PERIOD_DAYS } from "./jobChangeRules";

const TODAY = "2026-11-29";

/** An H-1B worker with an approved I-140 well past 180 days, no I-485, laid off, a similar job lined up. */
const BASE: JobChangeInput = {
  today: TODAY,
  stage: "i140-approved",
  i140Approved: { band: "180-plus" },
  withdrawn: "no",
  i485: "none",
  status: "h1b",
  reason: "laid-off",
  newJob: "same-similar",
};

const run = (patch: Partial<JobChangeInput>) => checkJobChange({ ...BASE, ...patch });
const part = (r: ReturnType<typeof checkJobChange>, key: FindingKey): Finding => {
  const f = r.findings.find((x) => x.key === key);
  if (!f) throw new Error(`no ${key} finding`);
  return f;
};
const text = (f: Finding) => [f.headline, ...f.detail].join(" ");
const steps = (r: ReturnType<typeof checkJobChange>) => r.steps.map((s) => s.text).join(" ");

describe("checkJobChange: the parts it always answers", () => {
  it("answers the priority date, the I-140, the PERM and wage request, the I-485 and the status, in that order", () => {
    expect(run({}).findings.map((f) => f.key)).toEqual(["priority-date", "i140", "perm", "i485", "status"]);
  });

  it("cites only rules the registry holds, and every finding cites one", () => {
    for (const stage of ["none", "pwd", "perm-filed", "perm-certified", "i140-pending", "i140-approved", "i140-denied"] as const) {
      for (const f of run({ stage }).findings) {
        expect(f.rules.length, `${stage} ${f.key}`).toBeGreaterThan(0);
        for (const id of f.rules) expect(JOB_CHANGE_RULES[id], id).toBeDefined();
      }
    }
  });

  it("ends every answer with having an attorney check the plan", () => {
    const s = run({}).steps;
    expect(s[s.length - 1]?.text).toMatch(/immigration attorney/);
  });
});

describe("the priority date (8 CFR 204.5(e))", () => {
  it("stays the person's once the I-140 is approved, with this employer or a new one", () => {
    const f = part(run({}), "priority-date");
    expect(f.tone).toBe("good");
    expect(f.rules).toContain("priority-date-kept");
  });

  it("stays even when the employer withdrew the approved I-140 inside 180 days", () => {
    const r = run({ withdrawn: "yes", withdrawnLate: "no" });
    expect(part(r, "priority-date").tone).toBe("good");
    expect(text(part(r, "priority-date"))).toMatch(/withdrawal isn.t one of those/i);
    expect(part(r, "i140").tone).toBe("bad");
  });

  it("isn't the person's to keep before any I-140 (no I-140 yet)", () => {
    for (const stage of ["pwd", "perm-filed", "perm-certified"] as const) {
      const f = part(run({ stage }), "priority-date");
      expect(f.tone, stage).toBe("warn");
      expect(text(f)).toMatch(/approved/);
    }
  });

  it("has nothing to lose when nothing is filed", () => {
    expect(part(run({ stage: "none" }), "priority-date").tone).toBe("info");
  });

  it("comes only from an approval while the I-140 is pending", () => {
    const f = part(run({ stage: "i140-pending" }), "priority-date");
    expect(f.tone).toBe("warn");
    expect(f.rules).toEqual(expect.arrayContaining(["priority-date-kept", "denied-no-date"]));
  });

  it("is lost with a pending I-140 the employer withdrew, unless the I-485 had run 180 days", () => {
    expect(part(run({ stage: "i140-pending", withdrawn: "yes" }), "priority-date").tone).toBe("bad");
    const saved = run({ stage: "i140-pending", withdrawn: "yes", i485: "pending", i485Filed: { band: "180-plus" } });
    expect(part(saved, "priority-date").tone).toBe("warn");
    expect(part(saved, "priority-date").rules).toContain("supplement-j");
  });

  it("is never set by a denied I-140", () => {
    const f = part(run({ stage: "i140-denied" }), "priority-date");
    expect(f.tone).toBe("bad");
    expect(f.rules).toContain("denied-no-date");
  });
});

describe("the I-140 (8 CFR 205.1(a)(3)(iii)(C) and (D))", () => {
  it("survives a withdrawal at exactly 180 days after approval", () => {
    const r = run({ i140Approved: { on: "2026-06-02" } });
    expect(part(r, "i140").tone).toBe("good");
    expect(r.dates).toContainEqual({ key: "i140-safe", label: expect.any(String), on: "2026-11-29" });
  });

  it("would be revoked by a withdrawal at 179 days, and names the day that changes", () => {
    const r = run({ i140Approved: { on: "2026-06-03" } });
    const f = part(r, "i140");
    expect(f.tone).toBe("warn");
    expect(text(f)).toMatch(/November 30, 2026/);
    expect(f.rules).toEqual(expect.arrayContaining(["withdrawal-180", "closure-180"]));
  });

  it("takes an exact date over the band the reader picked", () => {
    expect(part(run({ i140Approved: { on: "2026-06-03", band: "180-plus" } }), "i140").tone).toBe("warn");
  });

  it("falls back to the band when the date isn't a real day", () => {
    expect(part(run({ i140Approved: { on: "2026-02-30", band: "180-plus" } }), "i140").tone).toBe("good");
    expect(part(run({ i140Approved: { on: "", band: "under-180" } }), "i140").tone).toBe("warn");
  });

  it("is kept by the I-485's 180 days when the approval is younger", () => {
    const r = run({ i140Approved: { band: "under-180" }, i485: "pending", i485Filed: { band: "180-plus" } });
    expect(part(r, "i140").tone).toBe("good");
  });

  it("explains the line when the approval's age isn't known", () => {
    expect(part(run({ i140Approved: {} }), "i140").tone).toBe("info");
  });

  it("stays approved after a late withdrawal, though the job offer has ended", () => {
    const f = part(run({ withdrawn: "yes", withdrawnLate: "yes" }), "i140");
    expect(f.tone).toBe("good");
    expect(text(f)).toMatch(/job offer/);
  });

  it("depends on the withdrawal's timing when the reader isn't sure", () => {
    expect(part(run({ withdrawn: "yes", withdrawnLate: "unsure" }), "i140").tone).toBe("warn");
  });

  it("can't be approved once withdrawn while pending, unless the I-485 had run 180 days", () => {
    expect(part(run({ stage: "i140-pending", withdrawn: "yes" }), "i140").tone).toBe("bad");
    expect(part(run({ stage: "i140-pending", withdrawn: "yes", i485: "pending", i485Filed: { band: "180-plus" } }), "i140").tone).toBe("warn");
  });

  it("can't back anything once denied", () => {
    expect(part(run({ stage: "i140-denied" }), "i140").tone).toBe("bad");
  });

  it("isn't there to withdraw before an I-140 is filed", () => {
    expect(part(run({ stage: "perm-certified" }), "i140").tone).toBe("info");
  });
});

describe("the PERM and wage request (20 CFR 656.30(c)(2), 656.40(a))", () => {
  it("stay with the employer when the I-485 can't move", () => {
    const f = part(run({}), "perm");
    expect(f.tone).toBe("warn");
    expect(f.rules).toEqual(expect.arrayContaining(["perm-job", "pwd-employer"]));
  });

  it("stay behind the I-140 when the I-485 moves, so no new PERM is needed", () => {
    const f = part(run({ i485: "pending", i485Filed: { band: "180-plus" } }), "perm");
    expect(f.tone).toBe("good");
    expect(f.rules).toContain("portability");
  });
});

describe("the I-485 and AC21 portability (INA 204(j), 8 CFR 245.25)", () => {
  it("moves to a same or similar job at exactly 180 days pending, on Supplement J", () => {
    const r = run({ i485: "pending", i485Filed: { on: "2026-06-02" } });
    const f = part(r, "i485");
    expect(f.tone).toBe("good");
    expect(text(f)).toMatch(/Supplement J/);
    expect(f.rules).toEqual(expect.arrayContaining(["portability", "supplement-j"]));
    expect(r.dates).toContainEqual({ key: "i485-portable", label: expect.any(String), on: "2026-11-29" });
    expect(r.steps.some((s) => s.href?.includes("i-485supj"))).toBe(true);
  });

  it("can't move yet at 179 days, and names the day it can", () => {
    const f = part(run({ i485: "pending", i485Filed: { on: "2026-06-03" } }), "i485");
    expect(f.tone).toBe("warn");
    expect(text(f)).toMatch(/November 30, 2026/);
  });

  it("can move on a pending I-140 that's approved later", () => {
    const f = part(run({ stage: "i140-pending", i485: "pending", i485Filed: { band: "180-plus" } }), "i485");
    expect(f.tone).toBe("good");
    expect(text(f)).toMatch(/still needs approval/);
  });

  it("can't move to a different kind of job", () => {
    const r = run({ i485: "pending", i485Filed: { band: "180-plus" }, newJob: "different" });
    expect(part(r, "i485").tone).toBe("warn");
    expect(part(r, "perm").tone).toBe("warn");
    expect(steps(r)).toMatch(/new wage request and PERM/);
  });

  it("waits for an offer when there's no new job yet", () => {
    const f = part(run({ i485: "pending", i485Filed: { band: "180-plus" }, newJob: "none-yet" }), "i485");
    expect(f.tone).toBe("good");
    expect(text(f)).toMatch(/offer/);
  });

  it("can't move once denied, though the approved I-140's date stays", () => {
    const r = run({ i485: "denied" });
    expect(part(r, "i485").tone).toBe("bad");
    expect(part(r, "priority-date").tone).toBe("good");
  });

  it("can't move on a denied I-140 or one a withdrawal revoked", () => {
    expect(part(run({ stage: "i140-denied", i485: "pending", i485Filed: { band: "180-plus" } }), "i485").tone).toBe("bad");
    expect(part(run({ withdrawn: "yes", withdrawnLate: "no", i485: "pending", i485Filed: { band: "under-180" } }), "i485").tone).toBe("bad");
  });

  it("has nothing to move without an I-485, and a new employer starts a PERM", () => {
    const r = run({});
    expect(part(r, "i485").tone).toBe("info");
    expect(steps(r)).toMatch(/new wage request and PERM/);
    expect(steps(r)).toMatch(/priority date/);
  });

  it("ignores an I-485 answer before any I-140, since one can't be filed on nothing", () => {
    expect(part(run({ stage: "perm-filed", i485: "pending", i485Filed: { band: "180-plus" } }), "i485").tone).toBe("info");
  });
});

describe("the status and the 60-day grace period (8 CFR 214.1(l)(2))", () => {
  it("gives an H-1B worker up to 60 days, dated from the last paid day, and says a proposal isn't law", () => {
    const r = run({ lastDay: "2026-11-20" });
    const f = part(r, "status");
    expect(GRACE_PERIOD_DAYS).toBe(60);
    expect(text(f)).toMatch(/January 19, 2027/);
    expect(r.dates).toContainEqual({ key: "grace-ends", label: expect.any(String), on: "2027-01-19" });
    expect(f.rules).toEqual(expect.arrayContaining(["grace", "h1b-portability", "grace-proposal", "uscis-after-job-ends"]));
    expect(text(f)).toMatch(/proposed/);
  });

  it("covers leaving by choice the same way", () => {
    expect(part(run({ reason: "choice" }), "status").rules).toContain("grace");
  });

  it("tells L-1, O-1, TN and E workers a new petition must be approved first", () => {
    const f = part(run({ status: "grace-other" }), "status");
    expect(f.rules).not.toContain("h1b-portability");
    expect(text(f)).toMatch(/approved before you start/);
  });

  it("counts a pending I-485 as its own cover", () => {
    expect(part(run({ i485: "pending", i485Filed: { band: "180-plus" } }), "status").tone).toBe("good");
    const ead = part(run({ status: "ead-only", i485: "pending", i485Filed: { band: "under-180" } }), "status");
    expect(ead.tone).toBe("good");
    expect(ead.rules).not.toContain("grace");
  });

  it("treats a work permit answer without a pending I-485 as another status", () => {
    expect(part(run({ status: "ead-only" }), "status").tone).toBe("info");
  });

  it("points F-1 and other statuses to their own rules", () => {
    const r = run({ status: "other" });
    expect(part(r, "status").tone).toBe("info");
    expect(text(part(r, "status"))).toMatch(/OPT/);
  });

  it("offers a compelling circumstances work permit only with an approved I-140", () => {
    expect(steps(run({}))).toMatch(/compelling circumstances/);
    expect(steps(run({ stage: "perm-filed" }))).not.toMatch(/compelling circumstances/);
  });
});

describe("the next steps", () => {
  it("tells someone moving by choice to wait for the I-140's 180 days, with the day", () => {
    expect(steps(run({ reason: "choice", i140Approved: { on: "2026-08-01" } }))).toMatch(/wait.*January 28, 2027/i);
  });

  it("tells someone moving by choice to wait for the I-485's 180 days, with the day", () => {
    const r = run({ reason: "choice", i485: "pending", i485Filed: { on: "2026-10-01" } });
    expect(steps(r)).toMatch(/March 30, 2027/);
  });

  it("tells a laid-off worker the day Supplement J can go in, while the I-485 counts toward 180 days", () => {
    const r = run({ i485: "pending", i485Filed: { on: "2026-07-01" } });
    expect(steps(r)).toMatch(/From December 28, 2026, file Form I-485 Supplement J/);
    expect(steps(run({ i485: "pending", i485Filed: { on: "2026-07-01" }, newJob: "different" }))).not.toMatch(/Supplement J/);
  });

  it("asks a laid-off worker to ask whether the employer will withdraw a young I-140", () => {
    expect(steps(run({ i140Approved: { band: "under-180" } }))).toMatch(/withdraw/);
    expect(steps(run({ i140Approved: { band: "under-180" }, reason: "choice" }))).not.toMatch(/Ask the employer/);
  });
});
