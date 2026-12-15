import { CheckIcon, MinusIcon, QuestionIcon } from "@phosphor-icons/react/ssr";

/**
 * Each mark's Phosphor icon, drawn once for the page (Nov 29 2026): every mark points to it with <use>, so the grid's
 * hundreds of marks don't each carry a whole icon (they were a quarter of the page). The page renders this once, before
 * any mark. A server part: the client parts that draw marks (marks.tsx) only point to it.
 */
export function MarkSprite() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute" focusable="false">
      <defs>
        <symbol id="tm-check" viewBox="0 0 256 256"><CheckIcon weight="bold" size="100%" /></symbol>
        <symbol id="tm-minus" viewBox="0 0 256 256"><MinusIcon weight="bold" size="100%" /></symbol>
        <symbol id="tm-question" viewBox="0 0 256 256"><QuestionIcon weight="bold" size="100%" /></symbol>
      </defs>
    </svg>
  );
}
