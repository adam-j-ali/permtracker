/** A label at `at` percent of a bar: near an end it hangs inward, so it never runs off the card on a phone. */
export function hangInward(at: number): string {
  return at < 18 ? "translate-x-0" : at > 82 ? "-translate-x-full" : "-translate-x-1/2";
}
