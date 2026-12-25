import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { afterUnsavedWork } from "@/lib/forms/unsavedGuard";

import { useUnsavedChanges } from "../useUnsavedChanges";

describe("signing out by hand with unsaved work", () => {
  it("asks once, keeps the form on Stay, and signs out on Leave with no question from the browser", () => {
    const signOut = vi.fn();
    const { result, unmount } = renderHook(() => useUnsavedChanges());
    act(() => result.current.setDirty(true));

    act(() => afterUnsavedWork(signOut));
    expect(signOut).not.toHaveBeenCalled();
    expect(result.current.shouldShowDialog).toBe(true);
    act(() => result.current.cancelNavigation());
    expect(signOut).not.toHaveBeenCalled();

    act(() => afterUnsavedWork(signOut));
    act(() => result.current.confirmNavigation());
    expect(signOut).toHaveBeenCalledTimes(1);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    unmount();
  });

  it("asks nothing with nothing typed, or once the form is gone", () => {
    const signOut = vi.fn();
    const { result, unmount } = renderHook(() => useUnsavedChanges());
    act(() => afterUnsavedWork(signOut));
    expect(signOut).toHaveBeenCalledTimes(1);
    act(() => result.current.setDirty(true));
    unmount();
    act(() => afterUnsavedWork(signOut));
    expect(signOut).toHaveBeenCalledTimes(2);
  });
});
