/**
 * Which element moved, for a page whose layout shift is over the line Google calls good. PostHog's own reading says how
 * far a page jumped and not what jumped, and its attribution option holds on to page elements, so this keeps a short
 * description of the largest shift's element and nothing else: its tag, id, classes and the names of its `data-`
 * attributes. Never its text, a value or an address, and never an id with a digit in it: those can name a record.
 */
const POOR_SHIFT = 0.1;
const MAX_CLASSES = 4;
const MAX_LENGTH = 120;

/** The largest shift seen on this page load that no input explains. */
let largest: { value: number; moved: string } | null = null;

export function describeElement(el: Element): string {
  const id = el.id && !/\d/.test(el.id) ? `#${el.id}` : "";
  const classes = [...el.classList].slice(0, MAX_CLASSES).map((c) => `.${c}`).join("");
  const data = el.getAttributeNames().filter((n) => n.startsWith("data-")).map((n) => `[${n}]`).join("");
  return `${el.tagName.toLowerCase()}${id}${classes}${data}`.slice(0, MAX_LENGTH);
}

type Shift = PerformanceEntry & {
  value: number;
  hadRecentInput: boolean;
  sources?: ReadonlyArray<{ node?: Node | null }>;
};

export function noteShift(entry: Pick<Shift, "value" | "hadRecentInput" | "sources">): void {
  if (entry.hadRecentInput || (largest && entry.value <= largest.value)) return;
  const node = entry.sources?.find((s) => s.node)?.node;
  const el = node instanceof Element ? node : node?.parentElement;
  if (el) largest = { value: entry.value, moved: describeElement(el) };
}

export function watchShifts(): void {
  if (typeof PerformanceObserver !== "function" || !PerformanceObserver.supportedEntryTypes?.includes("layout-shift")) return;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) noteShift(entry as Shift);
  }).observe({ type: "layout-shift", buffered: true });
}

/** Adds `shift_moved` to a page-speed event whose layout shift is over the line. */
export function addShiftTarget(event: { event?: string; properties?: Record<string, unknown> }): void {
  if (event.event !== "$web_vitals" || !largest || !event.properties) return;
  if (Number(event.properties.$web_vitals_CLS_value) > POOR_SHIFT) event.properties.shift_moved = largest.moved;
}
