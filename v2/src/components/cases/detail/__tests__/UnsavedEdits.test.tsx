import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { afterUnsavedWork } from "@/lib/forms/unsavedGuard";
import type { Id } from "@convex/_generated/dataModel";

vi.mock("convex/react", () => ({ useMutation: () => vi.fn(), useQuery: () => undefined }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));

import { CaseNameEditor } from "../CaseNameEditor";
import { NotesTab } from "../NotesTab";
import { UnsavedEdits } from "../UnsavedEdits";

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
