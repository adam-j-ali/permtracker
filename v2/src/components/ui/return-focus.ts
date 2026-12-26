import { useRef } from "react";

/**
 * Where the cursor goes when a dialog closes: back to what opened it. Radix gives it back only to its own trigger, so a
 * dialog opened from code left the cursor at the top of the page. A menu item that opened one is gone by then, so the
 * cursor goes to the button the menu hangs from.
 */

/** The button of the menu an item was just picked in, for the dialog that item opens. */
let left: { button: HTMLElement; at: number } | null = null;

/** Longer than a menu takes to close and a dialog to open, shorter than anyone opens another dialog in. */
const JUST_NOW_MS = 1_000;

/** Called as an item is picked: by the time its dialog opens, the item and its menu can be gone from the page. */
export function leavingMenu(item: Element): void {
  const by = item.closest('[role="menu"]')?.getAttribute("aria-labelledby");
  const button = by ? document.getElementById(by) : null;
  left = button ? { button, at: Date.now() } : null;
}

/** A tab hands the cursor to the open one of its row: a dialog can ask before a change of tab, and only the open tab is reached by Tab. */
const openTabOf = (at: HTMLElement): HTMLElement =>
  (at.getAttribute("role") === "tab" && at.closest('[role="tablist"]')?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')) || at;

type FocusHandler = ((event: Event) => void) | undefined;

/** The two focus handlers of a dialog's content, a caller's own run first: one that prevents the default keeps its say. */
export function useReturnFocus(onOpenAutoFocus: FocusHandler, onCloseAutoFocus: FocusHandler) {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: (event: Event) => {
      const at = document.activeElement;
      opener.current = left && Date.now() - left.at < JUST_NOW_MS ? left.button : at instanceof HTMLElement && at !== document.body ? at : null;
      left = null;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented || !opener.current?.isConnected) return;
      event.preventDefault();
      openTabOf(opener.current).focus();
    },
  };
}
