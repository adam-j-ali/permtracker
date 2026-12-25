import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The lead as the answer, then on its own smaller line the quarter it's for. The sentence itself is unchanged, and one
 * that doesn't name the quarter prints once, unsplit.
 */
export function answerThenDate(sentence: string, quarter: string) {
  const at = sentence.indexOf(` in ${quarter}`);
  if (at < 0) return keepWhole(sentence);
  return (
    <>
      {keepWhole(sentence.slice(0, at))}{" "}
      <span className="block max-sm:mt-1 max-sm:text-sm">{keepWhole(sentence.slice(at + 1))}</span>
    </>
  );
}
