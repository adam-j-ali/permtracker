import { keepWhole } from "@/components/ui/keep-whole";

/** The length a sentence ends on ("9 months", "12.1 months"), which a line break never splits. */
const LENGTH_AT_END = / (\S+ (?:months?|days?|years?))$/;

function lengthWhole(answer: string) {
  const length = LENGTH_AT_END.exec(answer)?.[1];
  if (!length) return keepWhole(answer);
  return (
    <>
      {keepWhole(answer.slice(0, -length.length - 1))} <span className="whitespace-nowrap">{length}</span>
    </>
  );
}

/**
 * The lead as the answer, then on its own smaller line the quarter it's for. The sentence itself is unchanged, and one
 * that doesn't name the quarter prints once, unsplit.
 */
export function answerThenDate(sentence: string, quarter: string) {
  const at = sentence.indexOf(` in ${quarter}`);
  if (at < 0) return keepWhole(sentence);
  return (
    <>
      {/* Its lines are even, so a wide screen doesn't leave the length alone on a second one. */}
      <span className="block text-balance">{lengthWhole(sentence.slice(0, at))}</span>{" "}
      <span className="block max-sm:mt-1 max-sm:text-sm">{keepWhole(sentence.slice(at + 1))}</span>
    </>
  );
}
