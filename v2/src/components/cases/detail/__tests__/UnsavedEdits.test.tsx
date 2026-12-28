import { useState } from "react";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { afterUnsavedWork } from "@/lib/forms/unsavedGuard";
import type { Id } from "@convex/_generated/dataModel";

vi.mock("convex/react", () => ({ useMutation: () => vi.fn(), useQuery: () => undefined }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));

import type { TabId } from "@/lib/cases/caseTabs";
import { CaseDetailTabs, TabPanel } from "../CaseDetailTabs";
import { CaseNameEditor } from "../CaseNameEditor";
import { NotesTab } from "../NotesTab";
import { UnsavedEdits, useLeaveTab } from "../UnsavedEdits";

afterEach(cleanup);

const leave = () => {
  const signOut = vi.fn();
  act(() => afterUnsavedWork(signOut));
  return signOut;
};

describe("signing out from a case page with something typed", () => {
  it("asks once for a name, keeps it on Stay, and adds nothing to the history", () => {
    render(<UnsavedEdits><CaseNameEditor caseId={"c" as Id<"cases">} name="Mine" /></UnsavedEdits>);
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(leave()).toHaveBeenCalledTimes(1); // open, nothing typed

    const before = window.history.length;
    fireEvent.change(screen.getByLabelText("Name this case"), { target: { value: "Ours" } });
    expect(leave()).not.toHaveBeenCalled();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /stay/i }));
    expect(screen.getByLabelText("Name this case")).toHaveProperty("value", "Ours");
    expect(window.history.length).toBe(before);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(leave()).toHaveBeenCalledTimes(1);
  });

  it("asks for a note, and signs out on Leave", () => {
    render(<UnsavedEdits><NotesTab notes={[]} onUpdateNotes={vi.fn()} /></UnsavedEdits>);
    fireEvent.change(screen.getAllByRole("textbox")[0]!, { target: { value: "Call the office" } });
    const signOut = leave();
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /leave/i }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});

function Tabs() {
  const [tab, setTab] = useState<TabId>("notes");
  const leaveTab = useLeaveTab();
  return (
    <>
      <CaseNameEditor caseId={"c" as Id<"cases">} name="Mine" />
      <CaseDetailTabs activeTab={tab} onTabChange={(t) => leaveTab(() => setTab(t))}>
        <TabPanel id="overview" activeTab={tab}>Overview here</TabPanel>
        <TabPanel id="notes" activeTab={tab}><NotesTab notes={[]} onUpdateNotes={vi.fn()} /></TabPanel>
      </CaseDetailTabs>
    </>
  );
}

describe("changing tab on a case page", () => {
  const tab = (name: RegExp) => screen.getByRole("tab", { name, hidden: true });
  const note = () => screen.getAllByPlaceholderText(/note/i)[0]!;

  it("asks before a typed note goes with its tab, by a press or a key, and keeps it on Stay", () => {
    render(<UnsavedEdits><Tabs /></UnsavedEdits>);
    fireEvent.change(note(), { target: { value: "Call the office" } });
    for (const go of [() => fireEvent.click(tab(/overview/i)), () => fireEvent.keyDown(tab(/notes/i), { key: "Home" })]) {
      go();
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: /stay/i }));
      expect(note()).toHaveProperty("value", "Call the office");
    }
    fireEvent.click(tab(/overview/i));
    fireEvent.click(screen.getByRole("button", { name: /leave/i }));
    expect(screen.getByText("Overview here")).toBeTruthy();
    expect(leave()).toHaveBeenCalledTimes(1);
  });

  it("puts the cursor on the tab that's open after the question, on Stay and on Leave", async () => {
    render(<UnsavedEdits><Tabs /></UnsavedEdits>);
    fireEvent.change(note(), { target: { value: "Call the office" } });
    for (const [answer, open] of [[/stay/i, /notes/i], [/leave/i, /overview/i]] as const) {
      tab(/notes/i).focus();
      fireEvent.keyDown(tab(/notes/i), { key: "Home" });
      fireEvent.click(screen.getByRole("button", { name: answer }));
      await act(() => new Promise((done) => setTimeout(done, 20)));
      expect(document.activeElement).toBe(tab(open));
    }
  });

  it("doesn't ask for a name being typed above the tabs, which stays open", () => {
    render(<UnsavedEdits><Tabs /></UnsavedEdits>);
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("Name this case"), { target: { value: "Ours" } });
    fireEvent.click(tab(/overview/i));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Overview here")).toBeTruthy();
    expect(screen.getByLabelText("Name this case")).toHaveProperty("value", "Ours");
  });
});
