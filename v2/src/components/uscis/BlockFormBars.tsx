import { FoldCaret } from "@/components/data/Fold";
import { BlockMixBar } from "@/components/uscis/BlockMixBar";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { FORM_FACES } from "@/lib/uscisFormFaces";
import { BLOCK_MIX_GROUPS, mixFromCounts, type BlockForm, type SampleGroup } from "@/lib/uscisSample";
import { formatShareOf, formatWholeShare } from "@convex/lib/format";

/** The forms shown before the rest fold: the ones most of a block's numbers are. */
const FIRST = 6;

/** One form: its name, its share approved and its status bar, and every outcome with its count once it's opened. */
function FormRow({ f, exact }: { f: BlockForm; exact: boolean }) {
  const counts = BLOCK_MIX_GROUPS.map((g) => g.from.reduce((n, k) => n + (f.figure.groups[k as SampleGroup]?.count ?? 0), 0));
  const mix = mixFromCounts(f.counted, counts);
  const called = FORM_FACES[f.form]?.called;
  return (
    <details className="group/fold">
      <summary className="block cursor-pointer list-none px-4 py-3 hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0">
            <span className="font-mono text-lg font-bold">{keepWhole(f.form)}</span>{" "}
            {called ? <span className="text-sm text-muted-foreground">{keepWhole(called)}</span> : null}
          </span>{" "}
          <span className="flex shrink-0 items-center gap-2 text-base">
            <span className="tabular-nums">
              <strong>{formatShareOf(counts[0] ?? 0, f.counted)}</strong> approved
            </span>{" "}
            <FoldCaret />
          </span>
        </span>{" "}
        <span className="mt-2 block">
          <BlockMixBar mix={mix} size="sm" label={`${formatInt(f.counted)} ${f.form} cases`} />
        </span>
      </summary>{" "}
      <div className="px-4 pb-4">
        <p className="text-sm text-muted-foreground">{`${formatInt(f.counted)} ${exact ? "cases" : "sampled"}`}</p>{" "}
        <ul className="mt-2 space-y-1">
          {mix.groups.map((g) => (
            <li key={g.key} className="flex items-baseline justify-between gap-3 text-base">
              {" "}
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={`inline-block size-3 border border-border ${g.fill}`} />
                {g.label}
              </span>{" "}
              <span className="whitespace-nowrap tabular-nums">
                <strong>{formatShareOf(g.n, f.counted)}</strong> <span className="text-muted-foreground">({formatInt(g.n)})</span>
              </span>
            </li>
          ))}
        </ul>{" "}
        {exact ? null : (
          <p className="mt-2 text-sm text-muted-foreground">
            Approved is likely between {formatWholeShare(f.approved.low)} and {formatWholeShare(f.approved.high)}.
          </p>
        )}
      </div>
    </details>
  );
}

/**
 * A block's forms in one list, each a status bar in the block card's own colours, so the forms compare at a glance
 * and a tap gives any one's counts. The smaller forms wait in one fold.
 */
export function BlockFormBars({ forms, block, exact }: { forms: BlockForm[]; block: string; exact: boolean }) {
  const rest = forms.slice(FIRST);
  const list = (shown: BlockForm[], label: string) => (
    <ul className="grid grid-cols-1 divide-y divide-border [&>*]:min-w-0" aria-label={label}>
      {shown.map((f) => (
        <li key={f.form}>
          {" "}
          <FormRow f={f} exact={exact} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mt-4 max-w-3xl">
      <ul className="flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm" aria-label="What the colours mean">
        {BLOCK_MIX_GROUPS.map((g) => (
          <li key={g.key} className="flex items-center gap-2">
            {" "}
            <span aria-hidden="true" className={`inline-block size-3 border border-border ${g.fill}`} />
            {g.label}
          </li>
        ))}
      </ul>{" "}
      <div className="object mt-3 bg-card">
        {list(forms.slice(0, FIRST), `The forms in ${block}`)}
        {rest.length ? (
          <details className="group/rest border-t-2 border-border">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 bg-tint px-4 py-2 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <span>{`${formatInt(rest.length)} more ${rest.length === 1 ? "form" : "forms"}`}</span>{" "}
              <FoldCaret className="group-open/fold:rotate-0 group-open/rest:rotate-180" />
            </summary>{" "}
            <div className="border-t border-border">{list(rest, `The smaller forms in ${block}`)}</div>
          </details>
        ) : null}
      </div>
    </div>
  );
}
