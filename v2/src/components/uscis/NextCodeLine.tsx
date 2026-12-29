import { BarRows } from "@/components/data/BarRows";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { NEXT_CODES_AS_OF, nextCode } from "@/lib/uscis/nextCodes";
import { cn } from "@/lib/utils";

/**
 * What came next for other people after a code, wherever a code is explained: labelled as our count, and nothing at
 * all where too few people shared the code on that form. Each bar is a share of everybody who shared the code.
 */
export function NextCodeLine({ form, code, className }: { form: string | null | undefined; code: string; className?: string }) {
  const next = nextCode(form, code);
  if (!next) return null;
  const of = formatInt(next.people);
  const title = `After ${code} on an ${form}: ${next.lead.charAt(0).toLowerCase()}${next.lead.slice(1)}`;
  return (
    <div className={cn("max-w-2xl border-l-4 border-data-info bg-soft-info px-4 py-3 text-base", className)}>
      <p className="m-0 font-semibold">{keepWhole(title)}</p>{" "}
      <BarRows
        className="mt-3"
        label={title}
        max={next.people}
        rows={next.rows.map((r) => ({ key: r.label, label: r.label, sub: r.when, value: r.people, text: `${formatInt(r.people)} of ${of}`, tone: r.when ? "blue" : "yellow" }))}
      />{" "}
      <p className="m-0 mt-3 text-sm">
        {`Our own count of the updates ${of} people shared, ${NEXT_CODES_AS_OF}${next.rows.length > 1 ? "; one person can be in two rows" : ""}. It isn't from USCIS, and it doesn't predict your case.`}
        {next.overcounted ? " People share most when they're approved, so H008 shows here more often than it really comes." : null}
      </p>
    </div>
  );
}
