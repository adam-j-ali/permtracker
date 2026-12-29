import { draftKey } from "@/lib/forms/caseDraft";
import { describe, it, expect } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import { AuthProvider, useAuthContext } from "../AuthContext";
import { readCarried, readCarriedNumber, rememberCarried, rememberCarriedNumber } from "@/lib/carriedCase";
import { RECENT_SEARCHES_KEY } from "@/lib/search/recentSearches";
import { carriedList } from "@/lib/import/carriedList";
import { carryPasted, PASTED_KEY } from "@/lib/uscis/pastedCarry";

// ============================================================================
// PROVIDER TESTS
// ============================================================================

describe("AuthProvider", () => {
  it("renders children", () => {
    render(
      <AuthProvider>
        <div data-testid="child">Child content</div>
      </AuthProvider>
    );

    expect(screen.getByTestId("child")).toBeInTheDocument();
    expect(screen.getByText("Child content")).toBeInTheDocument();
  });
});

// ============================================================================
// HOOK TESTS
// ============================================================================

describe("useAuthContext", () => {
  // Wrapper for hook tests
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <AuthProvider>{children}</AuthProvider>
  );

  // --------------------------------------------------------------------------
  // INITIAL STATE TESTS
  // --------------------------------------------------------------------------

  describe("Initial state", () => {
    it("authState is idle initially", () => {
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      expect(result.current.authState).toBe("idle");
    });

    it("isSigningOut is false initially", () => {
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      expect(result.current.isSigningOut).toBe(false);
    });
  });

  // --------------------------------------------------------------------------
  // STATE TRANSITION TESTS
  // --------------------------------------------------------------------------

  describe("State transitions", () => {
    it("beginSignOut transitions from idle to signingOut", () => {
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      act(() => {
        result.current.beginSignOut("chosen");
      });

      expect(result.current.authState).toBe("signingOut");
      expect(result.current.isSigningOut).toBe(true);
    });

    it("completeSignOut transitions from signingOut to idle", () => {
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      // First, begin sign out
      act(() => {
        result.current.beginSignOut("chosen");
      });
      expect(result.current.authState).toBe("signingOut");

      // Then complete it
      act(() => {
        result.current.completeSignOut();
      });

      expect(result.current.authState).toBe("idle");
      expect(result.current.isSigningOut).toBe(false);
    });

    it("cancelSignOut transitions from signingOut to idle", () => {
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      // First, begin sign out
      act(() => {
        result.current.beginSignOut("chosen");
      });
      expect(result.current.authState).toBe("signingOut");

      // Then cancel it
      act(() => {
        result.current.cancelSignOut();
      });

      expect(result.current.authState).toBe("idle");
      expect(result.current.isSigningOut).toBe(false);
    });

    it("beginSignOut is a no-op when already signingOut", () => {
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      // Begin sign out
      act(() => {
        result.current.beginSignOut("chosen");
      });
      expect(result.current.authState).toBe("signingOut");

      // Call beginSignOut again
      act(() => {
        result.current.beginSignOut("chosen");
      });

      // State should still be signingOut (no error, no change)
      expect(result.current.authState).toBe("signingOut");
    });

    it("beginSignOut drops a pasted USCIS account and a checked case list waiting to be saved, so the next account here never sees them", () => {
      carryPasted([{ receipt: "IOE0000000000", form: "I-485", status: null, receivedOn: null, updates: [] } as never]);
      carriedList.put({ valid: [{ employerName: "Example" }], duplicates: [], errors: [], warnings: [], filledExpirations: [] } as never);
      expect(carriedList.read()).not.toBeNull();
      const { result } = renderHook(() => useAuthContext(), { wrapper });
      act(() => result.current.beginSignOut("chosen"));
      expect(window.sessionStorage.getItem(PASTED_KEY)).toBeNull();
      expect(carriedList.read()).toBeNull();
    });

    it("beginSignOut takes a half-entered case away, and only the inactivity sign-out leaves it in the tab", () => {
      const key = draftKey(undefined);
      window.sessionStorage.setItem(key, "{}");
      const idle = renderHook(() => useAuthContext(), { wrapper });
      act(() => idle.result.current.beginSignOut("idle"));
      expect(window.sessionStorage.getItem(key)).toBe("{}");
      const byHand = renderHook(() => useAuthContext(), { wrapper });
      act(() => byHand.result.current.beginSignOut("chosen"));
      expect(window.sessionStorage.getItem(key)).toBeNull();
    });

    it("beginSignOut clears the recent searches, so the next person at this browser starts with none", () => {
      window.localStorage.setItem(
        RECENT_SEARCHES_KEY,
        JSON.stringify([{ label: "Juniper Biologics", href: "/cases/c1", at: Date.UTC(2026, 10, 23) }]),
      );
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      act(() => {
        result.current.beginSignOut("chosen");
      });

      expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBeNull();
    });

    it("signing out by hand drops the number and dates carried from a lookup; the idle sign-out keeps them, like a draft", () => {
      const now = Date.now();
      rememberCarriedNumber({ number: "G-100-26125-000077" }, now);
      rememberCarried({ pwd: "2026-01-15" }, now);
      const idle = renderHook(() => useAuthContext(), { wrapper });
      act(() => idle.result.current.beginSignOut("idle"));
      expect(readCarriedNumber("", now)).toEqual({ number: "G-100-26125-000077" });

      const byHand = renderHook(() => useAuthContext(), { wrapper });
      act(() => byHand.result.current.beginSignOut("chosen"));
      expect(readCarriedNumber("", now)).toBeNull();
      expect(readCarried("", now)).toBeNull();
    });
  });

  // --------------------------------------------------------------------------
  // ERROR HANDLING TESTS
  // --------------------------------------------------------------------------

  describe("Error handling", () => {
    it("throws error when used outside provider", () => {
      // Suppress console.error for this test
      const originalError = console.error;
      console.error = () => {};

      expect(() => {
        renderHook(() => useAuthContext());
      }).toThrow("useAuthContext must be used within an AuthProvider");

      console.error = originalError;
    });
  });

  // --------------------------------------------------------------------------
  // DERIVED STATE TESTS
  // --------------------------------------------------------------------------

  describe("Derived state", () => {
    it("isSigningOut is true only when authState is signingOut", () => {
      const { result } = renderHook(() => useAuthContext(), { wrapper });

      // Initial: idle -> isSigningOut is false
      expect(result.current.authState).toBe("idle");
      expect(result.current.isSigningOut).toBe(false);

      // After beginSignOut: signingOut -> isSigningOut is true
      act(() => {
        result.current.beginSignOut("chosen");
      });
      expect(result.current.authState).toBe("signingOut");
      expect(result.current.isSigningOut).toBe(true);

      // After completeSignOut: idle -> isSigningOut is false
      act(() => {
        result.current.completeSignOut();
      });
      expect(result.current.authState).toBe("idle");
      expect(result.current.isSigningOut).toBe(false);
    });
  });
});
