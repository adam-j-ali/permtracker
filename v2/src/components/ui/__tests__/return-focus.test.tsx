// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "../alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../dropdown-menu";

afterEach(cleanup);

function FromMenu({ alert = false, onClose }: { alert?: boolean; onClose?: (e: Event) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>Your account</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpen(true)}>Give feedback</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {alert ? (
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogContent>
            <AlertDialogTitle>Delete it?</AlertDialogTitle>
            <AlertDialogDescription>For good.</AlertDialogDescription>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
          </AlertDialogContent>
        </AlertDialog>
      ) : (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent onCloseAutoFocus={onClose}>
            <DialogTitle>Give feedback</DialogTitle>
            <DialogDescription>We read everything.</DialogDescription>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

const openIt = async () => {
  const trigger = screen.getByRole("button", { name: "Your account" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Give feedback" }));
};

describe("closing a dialog", () => {
  it.each([[false, "dialog"], [true, "alertdialog"]] as const)("opened from a menu, puts the cursor back on the menu's button (alert: %s)", async (alert, role) => {
    render(<FromMenu alert={alert} />);
    await openIt();
    fireEvent.keyDown(await screen.findByRole(role), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Your account" })));
  });

  it("puts it back on a plain button that opened one from code", async () => {
    function FromButton() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Report a bug</button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
              <DialogTitle>Report a bug</DialogTitle>
              <DialogDescription>We read everything.</DialogDescription>
            </DialogContent>
          </Dialog>
        </>
      );
    }
    render(<FromButton />);
    const button = screen.getByRole("button", { name: "Report a bug" });
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(button));
  });

  it("leaves a caller's own choice alone", async () => {
    const mine = vi.fn((e: Event) => e.preventDefault());
    render(<FromMenu onClose={mine} />);
    await openIt();
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(mine).toHaveBeenCalledOnce());
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Your account" }));
  });
});
