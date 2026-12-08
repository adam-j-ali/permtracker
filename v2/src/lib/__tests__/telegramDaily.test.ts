import { describe, expect, it } from "vitest";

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
};

describe("the daily message's parts", () => {
  it("words each part from the day's figures, with its page", () => {
    // Act
    const parts = composeDailyParts(base);
    const byPart = Object.fromEntries(parts.map((p) => [p.part, p]));
    // Assert
    expect(byPart.perm!.text).toBe(
      "PERM: DOL decided 37 cases today: 32 certified, 4 denied, 1 withdrawn.\nAbout 480 days from filing to a decision. DOL is now deciding cases filed in April 2026.",
    );
    expect(byPart.perm!.url).toBe("https://permtracker.app/perm-updates/2026-12-07");
    expect(byPart.pwd!.text).toBe("Wage requests: DOL issued 410 wage determinations today.\nPERM wage requests take 4 months at DOL now.");
    expect(byPart.lca!.text).toBe("H-1B and other LCAs: 1,242 decided today, 1,200 certified.");
    expect(byPart.seasonal!.text).toBe("H-2A, H-2B and CW-1: 87 decided today, 85 certified.");
    expect(byPart.uscis!.text).toBe("USCIS, in our sample: 3 decisions dated today, 2 approved. By form: I-485 2, I-765 1.");
    expect(byPart.bulletin).toMatchObject({ text: "Visa bulletin: the December 2026 bulletin is out.", key: "2026-12" });
    // Never a whole receipt number in a message.
    expect(JSON.stringify(parts)).not.toMatch(/IOE\d{10}/);
  });

  it("leaves out a part with nothing new, and says nothing false when a read failed", () => {
    const parts = composeDailyParts({ ...base, perm: day({}), lca: null, uscis: [], pwd: null, pwdQueue: null });
    expect(parts.map((p) => p.part).sort()).toEqual(["bulletin", "seasonal"]);
  });

  it("offers every part, with defaults that need no setup", () => {
    expect([...DAILY_PARTS]).toEqual(["perm", "pwd", "lca", "seasonal", "uscis", "bulletin", "timelines"]);
    expect(DAILY_DEFAULTS.every((p) => DAILY_PARTS.includes(p))).toBe(true);
    expect(DAILY_DEFAULTS).toContain("perm");
  });
});

describe("the /daily command's words", () => {
  it("turns it on with the defaults, or off", () => {
    expect(parseDailyArgs("", null)).toEqual({ on: true, parts: [...DAILY_DEFAULTS] });
    expect(parseDailyArgs("off", ["perm"])).toEqual({ on: false, parts: ["perm"] });
  });

  it("adds and removes parts, by name or the words people use", () => {
    expect(parseDailyArgs("+lca -pwd", ["perm", "pwd"])).toEqual({ on: true, parts: ["perm", "lca"] });
    expect(parseDailyArgs("+h1b +i485", ["perm"])).toEqual({ on: true, parts: ["perm", "lca", "uscis"] });
    expect(parseDailyArgs("only uscis perm", ["pwd"])).toEqual({ on: true, parts: ["perm", "uscis"] });
    expect(parseDailyArgs("all", ["perm"])).toEqual({ on: true, parts: [...DAILY_PARTS] });
    expect(parseDailyArgs("defaults", ["lca"])).toEqual({ on: true, parts: [...DAILY_DEFAULTS] });
  });

  it("refuses words it doesn't know, keeping the chat's parts", () => {
    expect(parseDailyArgs("+weather", ["perm"])).toEqual({ error: 'I don\'t know "weather". The parts are: perm, pwd, lca, seasonal, uscis, bulletin, timelines.' });
  });
});
