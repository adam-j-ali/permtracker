import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("convex/nextjs", () => ({ fetchQuery: vi.fn(), fetchAction: vi.fn(), fetchMutation: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

const { createTools } = await import("../create-tools");
const { latestWords, toolsAskedFor } = await import("../asked-tools");

const onDashboard = (said: string, mode: "confirm" | "off" = "confirm") =>
  Object.keys(createTools("token", null, undefined, mode, { path: "/dashboard", pageType: "dashboard", timestamp: 1 } as never, undefined, said));

const said = (role: string, text: string) => ({ role, parts: [{ type: "text", text }] });

describe("the tools a message brings", () => {
  it("offers changes to many cases, settings and the calendar from any page, once asked", () => {
    expect(onDashboard("Close all my PWD cases")).toEqual(expect.arrayContaining(["bulkArchiveCases", "bulkMarkCases"]));
    expect(onDashboard("Turn off deadline reminders")).toContain("updateSettings");
    expect(onDashboard("Sync this one to my calendar")).toContain("syncToCalendar");
    expect(onDashboard("How long is the PERM queue?")).not.toContain("bulkDeleteCases");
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
});
