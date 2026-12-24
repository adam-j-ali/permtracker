import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { formatInt } from "@/lib/format";
import { formatShareOf, formatWholeShare } from "@convex/lib/format";
import { BLOCK_MIX_GROUPS, type BlockForm, type SampleGroup } from "@/lib/uscisSample";

/**
 * A block's forms as pictures: a card a form, a bar an outcome in the one status code, each with its word, its share
 * and how many of the cases checked stand there. The words carry the meaning, so the colour is never alone.
 */
export function BlockFormBars({ forms, block, exact }: { forms: BlockForm[]; block: string; exact: boolean }) {
  return (
    <ul className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
      {forms.map((f, i) => {
        const head = (
          <h3 className="font-heading text-lg font-bold">
            <span className="font-mono">{keepWhole(f.form)}</span>
          </h3>
        );
        const body = (
          <>
          <p className="text-sm text-muted-foreground">
            {formatInt(f.counted)} {exact ? "cases" : "sampled"} in {block}
          </p>{" "}
          <ul className="mt-3 space-y-2">
            {BLOCK_MIX_GROUPS.map((g) => {
              // "Other outcomes" gathers the rarer ones the sample keeps apart; a group it doesn't carry adds nothing.
              const parts = g.from.flatMap((k) => f.figure.groups[k as SampleGroup] ?? []);
              const count = parts.reduce((n, p) => n + p.count, 0);
              const share = parts.reduce((n, p) => n + p.share, 0);
              if (count <= 0) return null;
              return (
                <li key={g.key}>
                  <div className="flex items-baseline justify-between gap-3 text-base">
                    <span>{g.label}</span>{" "}
                    <span className="whitespace-nowrap tabular-nums">
                      <strong>{formatShareOf(count, f.counted)}</strong> <span className="text-muted-foreground">({formatInt(count)})</span>
                    </span>
                  </div>{" "}
                  <div aria-hidden="true" className="mt-1 h-3 border border-input bg-card">
                    <div className={`h-full min-w-[3px] ${g.fill}`} style={{ width: `${Math.min(100, share * 100)}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>{" "}
          {exact ? null : (
            <p className="mt-3 text-sm text-muted-foreground">
              Approved is likely between {formatWholeShare(f.approved.low)} and {formatWholeShare(f.approved.high)}.
            </p>
          )}
          </>
        );
        return (
          <li key={f.form} className="border-2 border-border bg-card p-4 sm:p-5">
            {/* A phone opens on the first form and keeps the others as their names, one tap from their bars. */}
            {i === 0 ? (
              <>
                {head} {body}
              </>
            ) : (
              <PhoneFold plain title={head}>
                {body}
              </PhoneFold>
            )}
          </li>
        );
      })}
    </ul>
  );
}
