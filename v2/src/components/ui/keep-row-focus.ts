/**
 * Keeps keyboard focus in a list when an action takes the pressed button away: an approval that moves a row to another
 * list, a removal. Mark the list's lasting wrapper `data-rows`, its heading `data-rows-heading tabIndex={-1}`, each row
 * `data-row={id}` and each action button `data-act="name"`. Call this with the pressed button before the action, and
 * call what it returns once the action has resolved (Convex has delivered the new list by then).
 *
 * Where focus goes, if it was lost: the same row when it's still listed (its same action, else its first button),
 * otherwise the next row's same action (the previous one's at the end of the list), and the heading when none is left.
 * A reader who has moved elsewhere is left there.
 */
export function keepRowFocus(pressed: HTMLElement): () => void {
  const list = pressed.closest<HTMLElement>("[data-rows]");
  const row = pressed.closest<HTMLElement>("[data-row]");
  if (!list || !row) return () => {};
  const at = [...list.querySelectorAll("[data-row]")].indexOf(row);
  const id = row.dataset.row;
  const act = pressed.dataset.act;
  return () => {
    // After React has drawn the new list.
    setTimeout(() => {
      const now = document.activeElement;
      if (now && now !== document.body && now !== pressed) return;
      if (pressed.isConnected) {
        pressed.focus();
        return;
      }
      const rows = [...list.querySelectorAll<HTMLElement>("[data-row]")];
      const same = rows.find((r) => r.dataset.row === id);
      const its = (r: HTMLElement) => r.querySelector<HTMLElement>(`[data-act="${act}"]`);
      const target = same
        ? (its(same) ?? same.querySelector<HTMLElement>("button"))
        : [...rows.slice(at), ...rows.slice(0, at).reverse()].map(its).find((b) => b);
      (target ?? list.querySelector<HTMLElement>("[data-rows-heading]"))?.focus();
    }, 0);
  };
}
