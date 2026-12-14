// @vitest-environment jsdom
/**
 * The privacy mask for screen sharing, wired to the page: the account's saved switch, this browser's copy before the
 * account loads, the shortcut, the note with its way out, the plain tab title, and Settings' switch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const save = vi.fn();
let profile: { privacyModeEnabled?: boolean } | null | undefined = {};

vi.mock("convex/react", () => ({
  useQuery: () => profile,
  useMutation: () => save,
}));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));
const reportError = vi.fn();
vi.mock("@/lib/errors", () => ({ handleOperationError: (...args: unknown[]) => reportError(...args) }));

import { PrivacyMask } from "../PrivacyMask";
import PrivacyMaskToggle from "@/components/settings/PrivacyMaskToggle";
import { MASKED_TAB_TITLE, PRIVACY_MASK_CLASS, PRIVACY_MASK_STORAGE_KEY, setPrivacyMask } from "@/lib/privacyMask";

const masked = () => document.documentElement.classList.contains(PRIVACY_MASK_CLASS);
const pressShortcut = () => fireEvent.keyDown(window, { key: "∏", code: "KeyP", altKey: true, shiftKey: true });

beforeEach(() => {
  save.mockReset();
  save.mockResolvedValue("profile-id");
  reportError.mockReset();
  profile = {};
  window.localStorage.clear();
  setPrivacyMask(false);
  document.title = "Cases | PERM Tracker";
});

afterEach(() => {
  // Unmount first: the switch tells every mounted reader, and a test's readers are gone by now.
  cleanup();
  setPrivacyMask(false);
  window.localStorage.clear();
});

describe("the privacy mask in the signed-in app", () => {
  it("follows the account's saved switch, with a note that says it's on and a plain tab title", () => {
    // Arrange
    profile = { privacyModeEnabled: true };
    // Act
    render(<PrivacyMask />);
    // Assert
    expect(masked()).toBe(true);
    expect(screen.getByTestId("privacy-mask-note")).toHaveTextContent("Privacy mask on");
    expect(document.title).toBe(MASKED_TAB_TITLE);
  });

  it("masks from this browser's copy while the account is still loading", () => {
    window.localStorage.setItem(PRIVACY_MASK_STORAGE_KEY, "1");
    profile = undefined;
    render(<PrivacyMask />);
    expect(masked()).toBe(true);
  });

  it("Alt+Shift+P turns it on and saves it, then off again, announcing each", async () => {
    // Arrange
    render(<PrivacyMask />);
    expect(masked()).toBe(false);

    // Act: on
    act(() => {
      pressShortcut();
    });

    // Assert
    expect(masked()).toBe(true);
    expect(save).toHaveBeenLastCalledWith({ privacyModeEnabled: true });
    expect(screen.getByText(/Privacy mask on\. Client details are blurred\./)).toBeInTheDocument();
    expect(document.title).toBe(MASKED_TAB_TITLE);

    // Act: off
    act(() => {
      pressShortcut();
    });

    // Assert: the page's own title comes back
    expect(masked()).toBe(false);
    expect(save).toHaveBeenLastCalledWith({ privacyModeEnabled: false });
    expect(screen.getByText("Privacy mask off.")).toBeInTheDocument();
    expect(screen.queryByTestId("privacy-mask-note")).not.toBeInTheDocument();
    expect(document.title).toBe("Cases | PERM Tracker");
  });

  it("ignores Cmd+K and Ctrl+Shift+P", () => {
    render(<PrivacyMask />);
    fireEvent.keyDown(window, { key: "k", code: "KeyK", metaKey: true });
    fireEvent.keyDown(window, { key: "P", code: "KeyP", ctrlKey: true, shiftKey: true });
    expect(masked()).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it("the note's Turn off takes it off and saves that", async () => {
    // Arrange
    profile = { privacyModeEnabled: true };
    const user = userEvent.setup();
    render(<PrivacyMask />);
    // Act
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    // Assert
    expect(masked()).toBe(false);
    expect(save).toHaveBeenCalledWith({ privacyModeEnabled: false });
  });

  it("a failed save keeps the page masked as asked, and says the account didn't keep it", async () => {
    // Arrange
    save.mockRejectedValue(new Error("offline"));
    render(<PrivacyMask />);
    // Act
    act(() => {
      pressShortcut();
    });
    // Assert
    await waitFor(() => expect(reportError).toHaveBeenCalled());
    expect(masked()).toBe(true);
    expect(reportError.mock.calls[0]![1]).toMatchObject({
      userMessage: "The privacy mask is on here, but your account didn’t save it. Try again.",
    });
  });

  it("leaving the signed-in app takes the mask off the page", () => {
    profile = { privacyModeEnabled: true };
    const { unmount } = render(<PrivacyMask />);
    expect(masked()).toBe(true);
    unmount();
    expect(masked()).toBe(false);
  });
});

describe("Settings' switch for the mask", () => {
  it("is a labelled switch with its shortcut that reads and saves the mask", async () => {
    // Arrange
    const user = userEvent.setup();
    render(<PrivacyMaskToggle />);
    const sw = screen.getByRole("switch", { name: "Blur client details" });
    expect(sw).not.toBeChecked();
    expect(sw).toHaveAttribute("aria-keyshortcuts", "Alt+Shift+P");
    // Act
    await user.click(sw);
    // Assert
    expect(sw).toBeChecked();
    expect(masked()).toBe(true);
    expect(save).toHaveBeenCalledWith({ privacyModeEnabled: true });
  });

  it("agrees with the shortcut", () => {
    render(
      <>
        <PrivacyMask />
        <PrivacyMaskToggle />
      </>,
    );
    act(() => {
      pressShortcut();
    });
    expect(screen.getByRole("switch", { name: "Blur client details" })).toBeChecked();
  });
});
