import { describe, expect, it } from "vitest";

import { dailyReply } from "@convex/lib/telegramDailyParts";
import { composeDailyParts, DAILY_DEFAULTS, DAILY_PARTS, parseDailyArgs, type DailyInputs } from "@/lib/telegramDaily";

const day = (over: Partial<{ certified: number; denied: number; withdrawn: number }>) => ({
  certified: 0, denied: 0, withdrawn: 0, ...over,
});

const base: DailyInputs = {
  day: "2026-12-07",
  perm: day({ certified: 32, denied: 4, withdrawn: 1 }),
  pwd: day({ certified: 410 }),
  lca: day({ certified: 1200, denied: 30, withdrawn: 12 }),
  seasonal: day({ certified: 85, denied: 2 }),
  permQueue: "About 480 days from filing to a decision. DOL is now deciding cases filed in April 2026.",
  pwdQueue: "PERM wage requests take 4 months at DOL now.",
  uscis: [
    { receipt: "IOE0000000001", grp: "approved", status: "Case Was Approved", form: "I-485" },
    { receipt: "IOE0000000002", grp: "approved", status: "Case Was Approved", form: "I-765" },
    { receipt: "IOE0000000003", grp: "denied", status: "Case Was Denied", form: "I-485" },
  ],
  bulletinMonth: "2026-12",
  nvc: null,
  consulate: null,
};

describe("the day message's parts", () => {
  const inputs: DailyInputs = {
    ...base,
    perm: { ...day({ certified: 32, denied: 4, withdrawn: 1 }), certifiedByMonth: [{ month: "2026-03", n: 9 }, { month: "2026-04", n: 21 }, { month: "2026-02", n: 2 }], certifiedMedian: "2026-03-31" },
    pwd: { ...day({ certified: 410 }), certifiedByMonth: [{ month: "2026-08", n: 410 }], certifiedMedian: "2026-08-20" },
    permSteps: { rfi: 12, audit: 3, supervised: 0, onHold: 2, appeals: 1 },
    permFront: { month: "April 2026", by: "our check of December 7, 2026" },
    uscisReceived: { "2026-03": 2 },
    policy: [{ type: "DOL OIG release", title: "An audit of PERM certifications", url: "https://permtracker.app/blog/dol-h1b-perm-audit" }],
    employers: [{ name: "An Employer LLC", url: "https://permtracker.app/perm-employers/an-employer-llc", n: 5 }],
  };

  it("words each part with a heading, measured figures and its pages by name", () => {
    // Act
    const byPart = Object.fromEntries(composeDailyParts(inputs).map((p) => [p.part, p]));
    // Assert: PERM, its wait measured from today's own certifications (March 31 to December 7 is 251 days)
    expect(byPart.perm!.title).toBe("PERM");
    expect(byPart.perm!.lines).toEqual([
      "DOL decided 37 cases today: 32 certified, 4 denied, 1 withdrawn.",
      "Most certified were filed in April 2026 (21) and March 2026 (9), and 2 from other months.",
      "The certified cases typically waited 251 days from filing.",
      "Also today: 12 RFIs, 3 audit letters, 2 cases put on hold, 1 appeal (reconsideration, review or BALCA).",
      "DOL is now deciding cases filed in April 2026, by our check of December 7, 2026.",
    ]);
    expect(byPart.perm!.links).toEqual([
      { label: "Today's PERM decisions", url: "https://permtracker.app/perm-updates/2026-12-07" },
      { label: "Check a case", url: "https://permtracker.app/perm-case-status" },
    ]);
    // Wage requests: every one from August, waiting 109 days (August 20 to December 7)
    expect(byPart.pwd!.lines).toEqual([
      "DOL issued 410 wage determinations today.",
      "All were for requests filed in August 2026.",
      "They typically waited 109 days from the request.",
    ]);
    expect(byPart.lca!.lines).toEqual(["1,242 applications decided today: 1,200 certified, 30 denied, 12 withdrawn."]);
    expect(byPart.uscis!.lines).toEqual([
      "3 decisions dated today: 2 approved, 1 denied.",
      "Approved by form: I-485 1, I-765 1.",
      "Most approvals were received in March 2026 (2).",
    ]);
    expect(byPart.bulletin).toMatchObject({ lines: ["The December 2026 bulletin is out."], key: "2026-12" });
    expect(byPart.policy!.links[0]).toEqual({ label: "DOL OIG release: An audit of PERM certifications", url: "https://permtracker.app/blog/dol-h1b-perm-audit" });
    expect(byPart.employers!.links[0]).toEqual({ label: "An Employer LLC: 5", url: "https://permtracker.app/perm-employers/an-employer-llc" });
    // A plain copy for a bot older than the words, and never a whole receipt number.
    expect(byPart.perm!.text.startsWith("PERM: DOL decided 37 cases today")).toBe(true);
    expect(JSON.stringify(composeDailyParts(inputs))).not.toMatch(/IOE\d{10}/);
  });

  it("comes in the road's order, every part it could read", () => {
    expect(composeDailyParts(inputs).map((p) => p.part)).toEqual(["pwd", "perm", "lca", "seasonal", "uscis", "bulletin", "policy", "employers"]);
  });

  it("says a part has nothing yet instead of leaving it out, and gives no part for a reading that failed", () => {
    // Act
    const parts = composeDailyParts({ ...inputs, perm: day({}), permSteps: null, lca: null, uscis: [], policy: [], employers: [], pwd: day({}), pwdQueue: "PERM wage requests take 3 to 4 months at DOL now." });
    const byPart = Object.fromEntries(parts.map((p) => [p.part, p]));
    // Assert
    expect(byPart.perm).toMatchObject({ empty: true, lines: ["No PERM decisions yet today.", "DOL is now deciding cases filed in April 2026, by our check of December 7, 2026."] });
    expect(byPart.pwd).toMatchObject({ empty: true, lines: ["No wage determinations yet today.", "PERM wage requests take 3 to 4 months at DOL now."] });
    expect(byPart.uscis).toMatchObject({ empty: true, lines: ["No decisions dated today yet on the receipts we check."] });
    expect(byPart.policy).toMatchObject({ empty: true, lines: ["Nothing new today."] });
    expect(byPart.lca).toBeUndefined();
  });

  it("says DOL is closed on a Saturday, never that nothing is decided yet", () => {
    const parts = composeDailyParts({ ...inputs, day: "2026-12-26", perm: day({}), permSteps: null, pwd: day({}), lca: day({}), lcaDay: null });
    const byPart = Object.fromEntries(parts.map((p) => [p.part, p]));
    for (const p of ["perm", "pwd", "lca"] as const) expect(byPart[p]).toMatchObject({ empty: true });
    expect([byPart.perm!.lines[0], byPart.pwd!.lines[0], byPart.lca!.lines[0]]).toEqual(Array(3).fill("DOL is closed today, Saturday."));
  });

  it("names the newest whole day for a part read once a day, and says when today's come (Dec 8 2026)", () => {
    // DOL's LCA and H-2 decisions are checked once, before 7 AM, so they count to the DOL day before; a USCIS day is
    // whole once its cases have been checked again. At 8 PM each said "none today", which read as a day with nothing.
    const parts = composeDailyParts({ ...inputs, lcaDay: "2026-12-06", seasonalDay: "2026-12-06", uscisDay: "2026-12-06" });
    const byPart = Object.fromEntries(parts.map((p) => [p.part, p]));
    expect(byPart.lca!.lines[0]).toBe("Sunday, December 6: 1,242 applications decided: 1,200 certified, 30 denied, 12 withdrawn.");
    expect(byPart.lca!.lines.at(-1)).toBe("Today's come tomorrow.");
    expect(byPart.lca!.empty).toBe(false);
    expect(byPart.seasonal!.lines[0]).toMatch(/^Sunday, December 6: /);
    expect(byPart.uscis!.lines[0]).toBe("3 decisions dated Sunday, December 6: 2 approved, 1 denied.");
    expect(byPart.uscis!.lines.at(-1)).toBe("Later days are still filling in.");
  });

  it("keeps today's words when the counts are today's", () => {
    const byPart = Object.fromEntries(composeDailyParts({ ...inputs, lcaDay: "2026-12-07" }).map((p) => [p.part, p]));
    expect(byPart.lca!.lines).toEqual(["1,242 applications decided today: 1,200 certified, 30 denied, 12 withdrawn."]);
  });

  it("offers every part, with defaults that need no setup", () => {
    expect([...DAILY_PARTS]).toEqual(["pwd", "perm", "lca", "seasonal", "uscis", "bulletin", "nvc", "consulate", "policy", "employers", "timelines"]);
    expect(DAILY_DEFAULTS.every((p) => DAILY_PARTS.includes(p))).toBe(true);
    expect(DAILY_DEFAULTS).toEqual(["pwd", "perm", "uscis", "bulletin", "policy", "timelines"]);
  });
});

describe("the /daily command's words", () => {
  it("turns it on with the defaults, or off", () => {
    expect(parseDailyArgs("", null)).toEqual({ on: true, parts: [...DAILY_DEFAULTS] });
    expect(parseDailyArgs("off", ["perm"])).toEqual({ on: false, parts: ["perm"] });
    expect(parseDailyArgs("none", ["perm"])).toEqual({ on: false, parts: ["perm"] });
  });

  it("adds and removes parts, by name or the words people use", () => {
    expect(parseDailyArgs("+lca -pwd", ["perm", "pwd"])).toEqual({ on: true, parts: ["perm", "lca"] });
    expect(parseDailyArgs("+h1b +i485", ["perm"])).toEqual({ on: true, parts: ["perm", "lca", "uscis"] });
    expect(parseDailyArgs("+news +sponsors", ["perm"])).toEqual({ on: true, parts: ["perm", "policy", "employers"] });
    expect(parseDailyArgs("only uscis perm", ["pwd"])).toEqual({ on: true, parts: ["perm", "uscis"] });
    expect(parseDailyArgs("all", ["perm"])).toEqual({ on: true, parts: [...DAILY_PARTS] });
    expect(parseDailyArgs("defaults", ["lca"])).toEqual({ on: true, parts: [...DAILY_DEFAULTS] });
  });

  it("refuses words it doesn't know, keeping the chat's parts", () => {
    expect(parseDailyArgs("+weather", ["perm"])).toEqual({ error: 'I don\'t know "weather". The parts are: pwd, perm, lca, seasonal, uscis, bulletin, nvc, consulate, policy, employers, timelines.' });
  });
});

describe("/daily now and /today: the figures at once, changing nothing", () => {
  it("reads the chat's parts while its evening message is on, else the defaults", () => {
    expect(parseDailyArgs("now", ["uscis"], true)).toEqual({ now: true, parts: ["uscis"] });
    expect(parseDailyArgs("now", ["uscis"], false)).toEqual({ now: true, parts: [...DAILY_DEFAULTS] });
    expect(parseDailyArgs("now", null, false)).toEqual({ now: true, parts: [...DAILY_DEFAULTS] });
    expect(parseDailyArgs("now", [], true)).toEqual({ now: true, parts: [...DAILY_DEFAULTS] });
  });

  it("reads just the parts named, by name or the words people use, wherever now sits", () => {
    expect(parseDailyArgs("now uscis perm", ["lca"], true)).toEqual({ now: true, parts: ["perm", "uscis"] });
    expect(parseDailyArgs("now h1b, i485", null, false)).toEqual({ now: true, parts: ["lca", "uscis"] });
    expect(parseDailyArgs("uscis now", null, false)).toEqual({ now: true, parts: ["uscis"] });
    expect(parseDailyArgs("today uscis", null, false)).toEqual({ now: true, parts: ["uscis"] });
    expect(parseDailyArgs("now only uscis", ["perm"], true)).toEqual({ now: true, parts: ["uscis"] });
    expect(parseDailyArgs("now +lca uscis", ["perm"], true)).toEqual({ now: true, parts: ["lca", "uscis"] });
    expect(parseDailyArgs("now all", ["lca"], true)).toEqual({ now: true, parts: [...DAILY_PARTS] });
    expect(parseDailyArgs("now defaults", ["lca"], true)).toEqual({ now: true, parts: [...DAILY_DEFAULTS] });
  });

  it("adds to or takes from the chat's parts when every part named carries a sign", () => {
    expect(parseDailyArgs("now -pwd +lca", ["perm", "pwd"], true)).toEqual({ now: true, parts: ["perm", "lca"] });
    expect(parseDailyArgs("now -pwd", ["lca"], false)).toEqual({ now: true, parts: DAILY_DEFAULTS.filter((p) => p !== "pwd") });
  });

  it("refuses a word it doesn't know with /daily's own reply, and an ask that leaves no part", () => {
    const known = "The parts are: pwd, perm, lca, seasonal, uscis, bulletin, nvc, consulate, policy, employers, timelines.";
    expect(parseDailyArgs("now weather", null, false)).toEqual({ error: `I don't know "weather". ${known}` });
    expect(parseDailyArgs("now off", ["perm"], true)).toEqual({ error: `I don't know "off". ${known}` });
    expect(parseDailyArgs("now -perm", ["perm"], true)).toEqual({ error: `That leaves no parts. ${known}` });
  });

  it("is named in /daily's replies, on or off", () => {
    expect(dailyReply(true, ["perm"])).toContain("/today sends the figures so far today the same way");
    expect(dailyReply(true, ["perm"])).toContain("Nothing: /daily off");
    expect(dailyReply(false, [])).toContain("/today still sends the figures so far today");
  });
});

describe("the NVC and consulate parts of the evening", () => {
  const week = (asOf: string, createdThrough: string) => ({ asOf, createdThrough, reviewedThrough: "2026-11-01", creationLagDays: 20, reviewLagDays: 30 });
  const moved = (forward: number) => ({ asOf: "2026-12-07", moved: { employment: { forward, back: 0 }, family: { forward: 0, back: 0 }, immediate: { forward: 0, back: 0 } } });
  const parts = (over: Partial<DailyInputs>) => Object.fromEntries(composeDailyParts({ ...base, ...over }).map((p) => [p.part, p]));

  it("leaves a part out of the evening when nothing moved, and names each update once by its day", () => {
    expect(parts({ nvc: [week("2026-12-07", "2026-11-10"), week("2026-11-30", "2026-11-10")] }).nvc!.empty).toBe(true);
    expect(parts({ consulate: moved(0) }).consulate!.empty).toBe(true);
    const got = parts({ nvc: [week("2026-12-07", "2026-11-17"), week("2026-11-30", "2026-11-10")], consulate: moved(2) });
    expect(got.nvc).toMatchObject({ empty: false, key: "2026-12-07" });
    expect(got.consulate).toMatchObject({ empty: false, key: "2026-12-07" });
    expect(got.consulate!.lines.join(" ")).toContain("forward at 2 consulates");
  });
});
