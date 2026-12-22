import { STACK_TONES, type StackSegment } from "@/components/data/BarRows";
import { AWAITING_COUNTRY_ORDER } from "@/lib/uscisQuarterlyShape";

/**
 * One category of an awaiting-a-visa count as a stacked bar by country of birth. A country with nobody waiting is left
 * out and the others keep their colours, so a country is one colour in every bar on the page.
 */
export function countryBar(count: (country: string) => number): { segments: StackSegment[]; tones: string[] } {
  const shown = AWAITING_COUNTRY_ORDER.filter((c) => c !== "TOTAL")
    .map((c, i) => ({ key: c, label: c, value: count(c), tone: STACK_TONES[i % STACK_TONES.length]! }))
    .filter((s) => s.value > 0);
  return { segments: shown.map(({ key, label, value }) => ({ key, label, value })), tones: shown.map((s) => s.tone) };
}
