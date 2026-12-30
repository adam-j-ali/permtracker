/**
 * Which element moved, for a page whose layout shift is over the line Google calls good. PostHog's own reading says how
 * far a page jumped and not what jumped, and its attribution option holds on to page elements, so this keeps a short
 * description of the largest shift's element and nothing else: its tag, id, classes and the names of its `data-`
 * attributes. Never its text or a value, and never an id with a digit in it: those can name a record.
 * With it, how many seconds after the page opened it moved, how far down (up is negative), which page the visitor was on
 * by then (the reading itself is filed under the page they landed on), and whether the browser was translating it: most
 * of these jumps never happen for us, so the event has to say what was different.
 */
const POOR_SHIFT = 0.1;
const MAX_CLASSES = 4;
const MAX_LENGTH = 120;

/** The largest shift seen on this page load that no input explains. */
let largest: { value: number; moved: string; seconds: number; down: number; page: string; translated: boolean } | null = null;

/** The classes Chrome's translation puts on the page while it's on. */
const TRANSLATED = /\btranslated-(ltr|rtl)\b/;

export function describeElement(el: Element): string {
  const id = el.id && !/\d/.test(el.id) ? `#${el.id}` : "";
  const classes = [...el.classList].slice(0, MAX_CLASSES).map((c) => `.${c}`).join("");
  const data = el.getAttributeNames().filter((n) => n.startsWith("data-")).map((n) => `[${n}]`).join("");
  return `${el.tagName.toLowerCase()}${id}${classes}${data}`.slice(0, MAX_LENGTH);
}

type Shift = PerformanceEntry & {
  value: number;
  hadRecentInput: boolean;
  sources?: ReadonlyArray<{ node?: Node | null; previousRect: Pick<DOMRectReadOnly, "y">; currentRect: Pick<DOMRectReadOnly, "y"> }>;
};

export function noteShift(entry: Pick<Shift, "value" | "hadRecentInput" | "sources" | "startTime">): void {
  if (entry.hadRecentInput || (largest && entry.value <= largest.value)) return;
  const source = entry.sources?.find((s) => s.node);
  const el = source?.node instanceof Element ? source.node : source?.node?.parentElement;
  if (!source || !el) return;
  largest = {
    value: entry.value,
    moved: describeElement(el),
    seconds: Math.round(entry.startTime / 1000),
    down: Math.round(source.currentRect.y - source.previousRect.y),
    page: window.location.pathname,
    translated: TRANSLATED.test(document.documentElement.className),
  };
}

export function watchShifts(): void {
  if (typeof PerformanceObserver !== "function" || !PerformanceObserver.supportedEntryTypes?.includes("layout-shift")) return;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) noteShift(entry as Shift);
  }).observe({ type: "layout-shift", buffered: true });
}

/** Adds `shift_moved` and what's known of the shift to a page-speed event whose layout shift is over the line. */
export function addShiftTarget(event: { event?: string; properties?: Record<string, unknown> }): void {
  if (event.event !== "$web_vitals" || !largest || !event.properties) return;
  if (!(Number(event.properties.$web_vitals_CLS_value) > POOR_SHIFT)) return;
  Object.assign(event.properties, {
    shift_moved: largest.moved,
    shift_seconds: largest.seconds,
    shift_down: largest.down,
    shift_page: largest.page,
    shift_translated: largest.translated,
  });
}
