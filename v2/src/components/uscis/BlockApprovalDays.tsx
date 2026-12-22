import { BarRows } from "@/components/data/BarRows";
import type { BlockApprovalDay } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";

const int = (n: number) => n.toLocaleString("en-US");

/** One block's approvals by day, newest first: the days the sample's moves hold, with the forms under each. */
export function BlockApprovalDays({ block, days }: { block: string; days: readonly BlockApprovalDay[] }) {
  if (days.length === 0) return null;
  return (
    <section className="mt-10 max-w-2xl" aria-labelledby="approval-days-title">
      <h2 id="approval-days-title" className="font-heading text-2xl font-bold">
        Approvals by day in {block}
      </h2>{" "}
      <p className="mt-2 text-base text-muted-foreground">
        The day on USCIS&apos;s notice, or the day the sample saw the approval when the notice has none. The newest days
        can still grow, as the sample checks more cases.
      </p>{" "}
      <BarRows
        className="mt-4"
        label={`Approvals in ${block}, by day`}
        rows={days.map((d) => ({
          key: d.day,
          label: formatAsOf(d.day) ?? d.day,
          sub: d.forms.map((f) => `${int(f.n)} ${f.form ?? "other"}`).join(", "),
          value: d.n,
          text: int(d.n),
        }))}
      />
    </section>
  );
}
