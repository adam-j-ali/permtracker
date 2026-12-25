import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { movesLine, movesSentence, moveWords, type PostedMoves as Moves } from "@/lib/postedMoves";
import { FoldCaret } from "@/components/data/Fold";

export const POSTED_MOVES_ID = "went-up-or-down";
const SHOWN = 8;
const day = (iso: string) => formatAsOf(iso) ?? iso;

export const postedMovesQuestion = (form: string) => `Did the ${form} processing time go up or down?`;
export const postedMovesAnswer = (form: string, moves: Moves) => movesSentence(form, moves, day);

export const postedMovesLine = (moves: Moves) => movesLine(moves, day);

/** What changed in USCIS's newest posting of a form's times, category by category, above the times themselves. */
export function PostedMoves({ form, moves }: { form: string; moves: Moves }) {
  const rest = moves.moved.slice(SHOWN);
  const row = (m: Moves["moved"][number]) => {
    const Icon = m.down === 0 ? ArrowUpIcon : m.up === 0 ? ArrowDownIcon : null;
    return (
      <li key={m.subtype} className="grid grid-cols-1 gap-x-6 border-b border-border/30 py-2 text-base sm:grid-cols-[1fr_auto] [&>*]:min-w-0">
        <span>{keepWhole(m.label)}{" "}</span>{" "}
        <span className="flex items-start gap-1.5 font-bold tabular-nums">
          {Icon ? <Icon weight="bold" aria-hidden="true" className="mt-1 size-4 shrink-0" /> : null}
          <span>
            {moveWords(m).split("; ").map((line) => (
              <span key={line} className="block">{line}{" "}</span>
            ))}
          </span>
        </span>
      </li>
    );
  };
  return (
    <section id={POSTED_MOVES_ID} aria-labelledby={`${POSTED_MOVES_ID}-h`} className="mb-6 max-w-3xl scroll-mt-24">
      <h3 id={`${POSTED_MOVES_ID}-h`} className="font-heading text-xl font-bold">
        <KeepWhole>{postedMovesQuestion(form)}</KeepWhole>
      </h3>{" "}
      <p className="mt-2 text-lg leading-relaxed">{keepWhole(postedMovesAnswer(form, moves))}</p>{" "}
      {moves.moved.length > 0 && moves.total > 1 ? <ul className="mt-2">{moves.moved.slice(0, SHOWN).map(row)}</ul> : null}{" "}
      {rest.length > 0 ? (
        <details className="group/fold mt-1">
          <summary className="link inline-flex min-h-11 cursor-pointer items-center gap-1.5">{`${rest.length} more that changed`}{" "}<FoldCaret /></summary>
          <ul>{rest.map(row)}</ul>
        </details>
      ) : null}{" "}
      <a href="#posted-follow" className="link inline-flex min-h-11 items-center font-bold">
        Get an email when it changes again
      </a>
    </section>
  );
}
