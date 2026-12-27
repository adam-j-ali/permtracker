import { mapFieldToInputName } from "@/components/forms/case-form.helpers";

/** Longer than a smooth scroll takes to start: focusing at once would cut it short. */
const SCROLL_STARTS_MS = 300;

/** Brings a case field's box into view and puts the cursor in it, opening the fold it sits in. False when it isn't on the page. */
export function focusField(field: string): boolean {
  const box = document.querySelector<HTMLElement>(`[name="${CSS.escape(mapFieldToInputName(field))}"]`);
  if (!box) return false;
  box.closest("details")?.setAttribute("open", "");
  box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  setTimeout(() => box.focus(), SCROLL_STARTS_MS);
  return true;
}
