// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "react-email";

import { htmlAndText } from "@convex/lib/emailRender";
import { NOTIFICATION_SETTINGS_PATH } from "@convex/lib/mailKinds";
import { DAY_SEVEN_QUESTION, type DaySevenContent } from "@convex/lib/daySeven";
import { DaySevenCheckIn } from "../DaySevenCheckIn";

/**
 * The day-7 email in each version: written around the person's own case, ending with the one question and the line
 * that says a person reads replies. Account mail, so its way out is Settings, never a token page.
 */

const road: DaySevenContent = {
  side: "waiting",
  name: "Jordan",
  body: {
    kind: "road",
    title: "Your green card",
    step: "Now: I-140",
    normal: "USCIS decides the immigrant petition.",
    watch: ["Each Monday, your summary email shows where it stands."],
    href: "/cases/c1",
  },
};

const cases: DaySevenContent = {
  side: "managing",
  name: "Priya",
  body: {
    kind: "cases",
    count: 3,
    next: { what: "PWD expiration", caseName: "A. Person at Acme Corp", day: "Monday, January 4", href: "/cases/c2" },
    watch: ["We email you before each deadline, worked out from the dates you enter."],
  },
};

const noneWaiting: DaySevenContent = { side: "waiting", name: "Sam", body: { kind: "none" } };
const noneManaging: DaySevenContent = { side: "managing", name: "Sam", body: { kind: "none" } };

const textOf = async (content: DaySevenContent) => (await htmlAndText(DaySevenCheckIn({ content }))).text;
const htmlOf = async (content: DaySevenContent) => render(DaySevenCheckIn({ content }));

describe("the day-7 email", () => {
  it("leads a waiting person with their road: the step, what happens on it, what we watch, and its page", async () => {
    // Act
    const text = await textOf(road);
    const html = await htmlOf(road);
    // Assert
    expect(text).toContain("Hi Jordan,");
    expect(text).toContain("Here's where your case stands.");
    expect(text).toContain("Now: I-140");
    expect(text).toContain("USCIS decides the immigrant petition.");
    expect(text).toContain("Each Monday, your summary email shows where it stands.");
    expect(html).toContain('href="https://permtracker.app/cases/c1"');
    expect(text).toContain("Open your journey");
  });

  it("gives a case manager the count, the next deadline with its case, and their cases", async () => {
    const text = await textOf(cases);
    expect(text).toContain("you have 3 cases in it.");
    expect(text).toContain("Next deadline: Monday, January 4");
    expect(text).toContain("PWD expiration, A. Person at Acme Corp");
    expect(text).toContain("Open your cases");
  });

  it("asks an account with no case to add one, in its own side's words", async () => {
    const waiting = await textOf(noneWaiting);
    const managing = await textOf(noneManaging);
    expect(waiting).toContain("Add your DOL case number, or a USCIS receipt number");
    expect(waiting).toContain("Add your case");
    expect(managing).toContain("Add your first case");
    expect(managing).toContain("Create your first case");
  });

  it("ends every version with the one question, answered by reply", async () => {
    for (const c of [road, cases, noneWaiting, noneManaging]) {
      const text = await textOf(c);
      expect(text).toContain(DAY_SEVEN_QUESTION);
      expect(text).toContain("Reply to this email and tell us. A person reads every reply.");
    }
  });

  it("is account mail: its way out is Settings, never the token page", async () => {
    for (const c of [road, cases, noneWaiting]) {
      const html = await htmlOf(c);
      expect(html).toContain(`https://permtracker.app${NOTIFICATION_SETTINGS_PATH}`.split("&").join("&amp;"));
      expect(html).toContain("Manage notification settings");
      expect(html).not.toContain("/prefs?token=");
    }
  });

  it("says nothing it has nothing for: no watch lines, no deadline card, when there are none", async () => {
    const quiet: DaySevenContent = { side: "managing", name: "Lee", body: { kind: "cases", count: 1, next: null, watch: [] } };
    const text = await textOf(quiet);
    expect(text).not.toContain("Next deadline");
    expect(text).toContain("you have 1 case in it.");
  });

  it("keeps the house voice: no exclamation mark, no long dash", async () => {
    for (const c of [road, cases, noneWaiting, noneManaging]) {
      expect(await textOf(c)).not.toMatch(/[!—]/);
    }
  });
});
