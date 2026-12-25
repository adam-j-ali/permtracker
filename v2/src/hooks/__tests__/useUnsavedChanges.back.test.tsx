import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useUnsavedChanges } from "../useUnsavedChanges";

afterEach(() => vi.restoreAllMocks());

describe("Back from a form with unsaved work", () => {
  it("Leave goes past the form and the guard's own entry, and the browser asks nothing more", () => {
    window.history.replaceState(null, "", "/cases/abc/edit");
    const go = vi.spyOn(window.history, "go").mockImplementation(() => {});
    const { result } = renderHook(() => useUnsavedChanges());
    act(() => result.current.setDirty(true));

    act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    expect(result.current.shouldShowDialog).toBe(true);
    act(() => result.current.confirmNavigation());

    expect(go).toHaveBeenCalledWith(-2);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });
});
