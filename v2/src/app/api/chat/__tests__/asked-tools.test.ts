import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("convex/nextjs", () => ({ fetchQuery: vi.fn(), fetchAction: vi.fn(), fetchMutation: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

const { createTools } = await import("../create-tools");
const { requiresConfirmation } = await import("@/lib/ai/tool-permissions");
const { latestWords, timeToAnswer, toolsAskedFor, toolsForStep } = await import("../asked-tools");

const onDashboard = (said: string, mode: "confirm" | "off" = "confirm") =>
  Object.keys(createTools("token", null, undefined, mode, { path: "/dashboard", pageType: "dashboard", timestamp: 1 } as never, undefined, said));

const said = (role: string, text: string) => ({ role, parts: [{ type: "text", text }] });

describe("when a reply stops looking things up", () => {
  const looked = (n: number, toolName = "masterSearch") => Array.from({ length: n }, () => ({ toolCalls: [{ toolName }] }));
  it("answers with what it has after half a minute, or before its last step", () => {
    expect(timeToAnswer("How long is the PERM queue?", looked(3), 12_000)).toBe(false);
    expect(timeToAnswer("How long is the PERM queue?", looked(3), 31_000)).toBe(true);
    expect(timeToAnswer("How long is the PERM queue?", looked(9), 12_000)).toBe(true);
  });
  it("never cuts short a change to a case", () => {
    expect(timeToAnswer("Mark the I-140 approved", looked(3), 40_000)).toBe(false);
    expect(timeToAnswer("It went out on Monday", looked(3, "openCaseForm"), 40_000)).toBe(false);
  });
});

describe("the tools a message brings", () => {
  it("offers changes to many cases, settings and the calendar from any page, once asked", () => {
    expect(onDashboard("Close all my PWD cases")).toEqual(expect.arrayContaining(["bulkArchiveCases", "bulkMarkCases"]));
    expect(onDashboard("Turn off deadline reminders")).toContain("updateSettings");
    expect(onDashboard("Sync this one to my calendar")).toContain("syncToCalendar");
    expect(onDashboard("How long is the PERM queue?")).not.toContain("bulkDeleteCases");
  });

  it("asks first before a case comes off the timeline, one or many, and offers it from any page", () => {
    for (const words of ["Take this case off my timeline", "Take the closed cases off my timeline"]) expect(onDashboard(words)).toContain("updateCase");
    expect(onDashboard("Take the closed cases off my timeline")).toContain("bulkMarkCases");
    for (const tool of ["updateCase", "bulkMarkCases"]) expect(requiresConfirmation(tool, "confirm"), tool).toBe(true);
  });

  it("opens the import box and the export menu, and never moves a file itself", async () => {
    for (const open of ["import", "export"] as const) {
      const tools = createTools("token", null, undefined, "confirm", { path: "/dashboard", pageType: "dashboard", timestamp: 1 } as never, undefined, open) as Record<string, { execute: (p: unknown, o: unknown) => Promise<unknown> }>;
      const out = (await tools.navigate!.execute({ path: "/cases", list: { open } }, {})) as { clientAction: { type: string; payload: { path: string } } };
      expect(out.clientAction.type).toBe("navigate");
      expect(new URL(out.clientAction.payload.path, "https://permtracker.app").searchParams.get("open")).toBe(open);
    }
  });

  it("brings no change at all while actions are off", () => {
    const tools = onDashboard("Delete all my cases and turn off reminders", "off");
    expect(tools).toContain("getSettings");
    for (const t of ["bulkDeleteCases", "bulkArchiveCases", "updateSettings", "deleteCase"]) expect(tools).not.toContain(t);
  });

  it("reads the person's last three messages, so a yes still has the change it answers", () => {
    const talk = [said("user", "bookmark every one"), said("assistant", "delete my templates?"), said("user", "yes")];
    expect(latestWords(talk)).toBe("bookmark every one\nyes");
    expect(toolsAskedFor(latestWords(talk))).toContain("bulkMarkCases");
    expect(toolsAskedFor(latestWords(talk))).not.toContain("deleteJobDescriptionTemplate");
  });

  it("brings cases by number, the road's goal and document labels only once asked, so a plain message stays the size it was", () => {
    const more = ["addCasesByNumber", "setRoadGoal", "labelDocument"];
    for (const t of more) expect(onDashboard("How long is the PERM queue?"), t).not.toContain(t);
    expect(onDashboard("Add G-100-25324-425560 to my cases")).toContain("addCasesByNumber");
    expect(onDashboard("I'm going for an NIW now")).toContain("setRoadGoal");
    expect(onDashboard("File the Sunday ad document under recruitment")).toContain("labelDocument");
    expect(onDashboard("Stop sending I-140 dates to my calendar")).toContain("updateSettings");
  });

  it("brings following, an export and an invitation once asked, and never while actions are off", () => {
    const reach = ["followCase", "followReceipt", "exportCases", "addReminderRecipient", "removeReminderRecipient", "inviteClient", "restoreCase", "setBulletinAlert", "linkFamilyCase", "changeClientLink"];
    for (const t of reach) expect(onDashboard("How long is the PERM queue?"), t).not.toContain(t);
    expect(onDashboard("Follow this case at DOL")).toEqual(expect.arrayContaining(["followCase", "followReceipt"]));
    expect(onDashboard("Download my closed cases as CSV")).toContain("exportCases");
    expect(onDashboard("Send the paralegal these reminders too")).toEqual(expect.arrayContaining(["addReminderRecipient", "removeReminderRecipient"]));
    expect(onDashboard("Invite my client to this case")).toContain("inviteClient");
    expect(onDashboard("Stop sharing this case with my client")).toContain("changeClientLink");
    for (const undo of ["Undo that", "I deleted Acme by mistake", "Can you bring it back?"]) expect(onDashboard(undo), undo).toContain("restoreCase");
    expect(onDashboard("Link my wife's case to mine")).toContain("linkFamilyCase");
    expect(onDashboard("Turn off the visa bulletin emails")).toContain("setBulletinAlert");
    for (const t of reach) expect(onDashboard("follow, export, invite, undo the delete, bulletin alert and remind sam@example.com", "off"), t).not.toContain(t);
  });

  it("offers cases by number to the managing side alone, as the page does", () => {
    const tools = (side: "waiting" | "managing") => Object.keys(createTools("token", null, undefined, "confirm", undefined, side, "Add G-100-25324-425560"));
    expect(tools("managing")).toContain("addCasesByNumber");
    expect(tools("waiting")).not.toContain("addCasesByNumber");
  });

  it("sends the two large case forms only with a step that needs them, and never leaves a change without a way in", () => {
    const forms = ["createCase", "updateCase"];
    const sent = (words: string, called: string[] = []) => toolsForStep(onDashboard(words), words, called.length ? [{ toolCalls: called.map((toolName) => ({ toolName })) }] : [])!;
    for (const words of ["How long is an I-130 taking?", "Which office is faster for an I-485?", "yes"]) {
      expect(sent(words), words).toContain("openCaseForm");
      for (const form of forms) expect(sent(words), words).not.toContain(form);
    }
    for (const words of ["Add a case for Acme", "Mark the I-140 approved", "the audit letter came 12/3/2026", "change its priority"]) {
      expect(sent(words), words).toEqual(expect.arrayContaining(forms));
      expect(sent(words), words).not.toContain("openCaseForm");
    }
    expect(sent("yes", ["openCaseForm"])).toEqual(expect.arrayContaining(forms));
    const off = onDashboard("Add a case for Acme", "off");
    for (const form of ["openCaseForm", ...forms]) expect(off).not.toContain(form);
    expect(toolsForStep(off, "Add a case for Acme", [])).toBeUndefined();
  });
});
