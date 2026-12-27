import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFunctionName } from "convex/server";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import DeleteNowDialog from "../DeleteNowDialog";

// MOCKS

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
  }),
}));

const mockSignOut = vi.fn();
vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({
    signOut: mockSignOut,
    signIn: mockSignIn,
  }),
  useAuthToken: () => null,
}));

const mockImmediateDelete = vi.fn();
const mockCheck = vi.fn();
const mockSignIn = vi.fn();
let asks: { status: string; data?: { email: string; hasPassword: boolean } } = { status: "success", data: { email: "person@example.com", hasPassword: false } };
vi.mock("convex/react", () => ({
  useAction: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "deleteNow:check" ? mockCheck : mockImmediateDelete),
  useQuery_experimental: () => asks,
  useMutation: () => vi.fn().mockResolvedValue(false),
}));

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
vi.mock("@/lib/toast", () => ({
  toast: {
    success: (msg: string) => mockToastSuccess(msg),
    error: (msg: string) => mockToastError(msg),
  },
  updateToastAuthState: vi.fn(),
}));

// TESTS

describe("DeleteNowDialog", () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockImmediateDelete.mockResolvedValue({ success: true });
    mockCheck.mockResolvedValue(null);
    mockSignOut.mockResolvedValue(undefined);
    asks = { status: "success", data: { email: "person@example.com", hasPassword: false } };
  });

  describe("Rendering", () => {
    it("renders dialog title and warning when open", () => {
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      expect(screen.getByText("Delete account now")).toBeInTheDocument();
      expect(
        screen.getByText(/deletes your account and everything listed here at once/)
      ).toBeInTheDocument();
    });

    it("does not render when open is false", () => {
      renderWithProviders(
        <DeleteNowDialog open={false} onOpenChange={vi.fn()} />
      );

      expect(screen.queryByText("Delete account now")).not.toBeInTheDocument();
    });

    it("shows checkbox acknowledgment", () => {
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      expect(
        screen.getByText("I understand this is immediate and irreversible")
      ).toBeInTheDocument();
    });

    it("shows confirmation input", () => {
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      expect(
        screen.getByPlaceholderText(/Type DELETE to confirm/i)
      ).toBeInTheDocument();
    });

    it("lists data that will be deleted", () => {
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      expect(screen.getByText("Your cases, with their dates, notes and documents")).toBeInTheDocument();
      expect(screen.getByText("Your chats with the assistant")).toBeInTheDocument();
      expect(screen.getByText("What you saved from your USCIS account")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "What stays and why" })).toHaveAttribute("href", "/privacy#data-retention-deletion");
    });
  });

  describe("Validation", () => {
    it("Delete Now button disabled when checkbox unchecked and input empty", () => {
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      const deleteButton = screen
        .getAllByRole("button")
        .find((btn) => btn.textContent?.includes("Delete now"));
      expect(deleteButton).toBeDisabled();
    });

    it("Delete Now button disabled when only checkbox checked", async () => {
      const user = userEvent.setup();
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      const checkbox = screen.getByRole("checkbox");
      await user.click(checkbox);

      const deleteButton = screen
        .getAllByRole("button")
        .find((btn) => btn.textContent?.includes("Delete now"));
      expect(deleteButton).toBeDisabled();
    });

    it("Delete Now button disabled when only input filled", async () => {
      const user = userEvent.setup();
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      const input = screen.getByPlaceholderText(/Type DELETE to confirm/i);
      await user.type(input, "DELETE");

      const deleteButton = screen
        .getAllByRole("button")
        .find((btn) => btn.textContent?.includes("Delete now"));
      expect(deleteButton).toBeDisabled();
    });

    it("Delete Now button enabled when both checkbox and input confirmed", async () => {
      const user = userEvent.setup();
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      const checkbox = screen.getByRole("checkbox");
      await user.click(checkbox);

      const input = screen.getByPlaceholderText(/Type DELETE to confirm/i);
      await user.type(input, "DELETE");

      await waitFor(() => {
        const deleteButton = screen
          .getAllByRole("button")
          .find((btn) => btn.textContent?.includes("Delete now"));
        expect(deleteButton).not.toBeDisabled();
      });
    });
  });

  describe("Interactions", () => {
    it("resets state when dialog closes", async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();
      const { rerender } = renderWithProviders(
        <DeleteNowDialog open={true} onOpenChange={onOpenChange} />
      );

      // Fill in confirmation
      const checkbox = screen.getByRole("checkbox");
      await user.click(checkbox);
      const input = screen.getByPlaceholderText(/Type DELETE to confirm/i);
      await user.type(input, "DELETE");

      // Close dialog
      const cancelButton = screen.getByRole("button", { name: /^Cancel$/i });
      await user.click(cancelButton);

      expect(onOpenChange).toHaveBeenCalledWith(false);

      // Reopen
      rerender(
        <DeleteNowDialog open={true} onOpenChange={onOpenChange} />
      );

      // Input and checkbox should be reset
      const newInput = screen.getByPlaceholderText(/Type DELETE to confirm/i);
      expect(newInput).toHaveValue("");
    });

    it("calls immediateAccountDeletion mutation on confirm", async () => {
      const user = userEvent.setup();
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      // Complete both confirmations
      const checkbox = screen.getByRole("checkbox");
      await user.click(checkbox);
      const input = screen.getByPlaceholderText(/Type DELETE to confirm/i);
      await user.type(input, "DELETE");

      // Click Delete Now
      await waitFor(() => {
        const deleteButton = screen
          .getAllByRole("button")
          .find((btn) => btn.textContent?.includes("Delete now"));
        expect(deleteButton).not.toBeDisabled();
      });

      const deleteButton = screen
        .getAllByRole("button")
        .find((btn) => btn.textContent?.includes("Delete now"));
      await user.click(deleteButton!);

      await waitFor(() => {
        expect(mockImmediateDelete).toHaveBeenCalledWith({});
      });
    });

    it("shows error toast on mutation failure", async () => {
      mockImmediateDelete.mockRejectedValue(new Error("Server error"));

      const user = userEvent.setup();
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);

      const checkbox = screen.getByRole("checkbox");
      await user.click(checkbox);
      const input = screen.getByPlaceholderText(/Type DELETE to confirm/i);
      await user.type(input, "DELETE");

      await waitFor(() => {
        const deleteButton = screen
          .getAllByRole("button")
          .find((btn) => btn.textContent?.includes("Delete now"));
        expect(deleteButton).not.toBeDisabled();
      });

      const deleteButton = screen
        .getAllByRole("button")
        .find((btn) => btn.textContent?.includes("Delete now"));
      await user.click(deleteButton!);

      await waitFor(() => {
        expect(mockToastError).toHaveBeenCalledWith("Your account couldn't be deleted just now. Nothing changed. Try again in a minute.");
      });
    });
  });

  describe("Who's there, asked again", () => {
    const deleteButton = () => screen.getByRole("button", { name: "Delete now" });
    const agree = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(screen.getByRole("checkbox"));
      await user.type(screen.getByPlaceholderText(/Type DELETE to confirm/i), "DELETE");
    };

    it("wants the account's password, and says a wrong one at its box with nothing else touched", async () => {
      asks = { status: "success", data: { email: "person@example.com", hasPassword: true } };
      mockCheck.mockResolvedValue({ why: "password", message: "That isn't your password." });
      const user = userEvent.setup();
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);
      await agree(user);
      expect(deleteButton()).toBeDisabled();
      await user.type(screen.getByLabelText(/Your password/), "not it");
      await user.click(deleteButton());
      expect(await screen.findByText("That isn't your password.")).toBeInTheDocument();
      expect(mockCheck).toHaveBeenCalledWith({ password: "not it" });
      expect(mockImmediateDelete).not.toHaveBeenCalled();
      expect(mockSignOut).not.toHaveBeenCalled();

      mockCheck.mockResolvedValue(null);
      await user.clear(screen.getByLabelText(/Your password/));
      await user.type(screen.getByLabelText(/Your password/), "the right one{Enter}");
      await waitFor(() => expect(mockImmediateDelete).toHaveBeenCalledWith({ password: "the right one" }));
      expect(screen.queryByText("That isn't your password.")).not.toBeInTheDocument();
    });

    it("sends an account with no password through Google again, and back to these settings", async () => {
      mockCheck.mockResolvedValue({ why: "signin", message: "Sign in with Google again first, so we know it's you." });
      const user = userEvent.setup();
      renderWithProviders(<DeleteNowDialog {...defaultProps} />);
      expect(screen.queryByLabelText(/Your password/)).not.toBeInTheDocument();
      await agree(user);
      await user.click(deleteButton());
      // Another Google account would come back to another account's "Delete now".
      expect(await screen.findByRole("alert")).toHaveTextContent("This account is person@example.com. Another Google account opens a different one.");
      await user.click(screen.getByRole("button", { name: "Sign in with Google again" }));
      expect(mockSignIn).toHaveBeenCalledWith("google", { redirectTo: "/settings?tab=support" });
      expect(mockImmediateDelete).not.toHaveBeenCalled();
    });

    it("waits for the server's answer, and still deletes on one that doesn't ask yet", async () => {
      asks = { status: "pending" };
      const user = userEvent.setup();
      const { rerender } = renderWithProviders(<DeleteNowDialog {...defaultProps} />);
      await agree(user);
      expect(deleteButton()).toBeDisabled();
      asks = { status: "error" };
      rerender(<DeleteNowDialog {...defaultProps} />);
      await user.click(deleteButton());
      await waitFor(() => expect(mockImmediateDelete).toHaveBeenCalledWith({}));
      expect(mockCheck).not.toHaveBeenCalled();
    });
  });
});
