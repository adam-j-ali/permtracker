import { BarRows } from "@/components/data/BarRows";
import { IntentLink } from "@/components/ui/intent-link";
import { entityHref } from "@/lib/entityPayload";
import type { EntityKind, EntityRow } from "@/lib/entityPayload";
import { formatInt } from "@/lib/format";

/** The most rows the picture draws. */
export const TOP_ENTITIES = 10;

/** A list page's first picture: the employers or law firms with the most filings, as bars, each opening its page. */
export function TopEntityBars({
  kind,
  rows,
  recentLabel,
  label,
}: {
  kind: Extract<EntityKind, "employer" | "attorney">;
  rows: readonly EntityRow[];
  /** What the 12-month count counts, said after it in a row's tip. */
  recentLabel: string;
  label: string;
}) {
  return (
    <BarRows
      inline
      label={label}
      rows={rows.slice(0, TOP_ENTITIES).map((e) => {
        const href = e.slug ? entityHref(kind, e.slug) : undefined;
        return {
          key: e.name,
          label: href ? (
            <IntentLink href={href} className="link break-words">
              {e.name}
            </IntentLink>
          ) : (
            e.name
          ),
          value: e.total,
          text: formatInt(e.total),
          href,
          tip: [
            e.name,
            `#${e.rank} by filings`,
            `${formatInt(e.total)} filings`,
            `${formatInt(e.certified)} certified, ${formatInt(e.denied)} denied`,
            e.medianDays !== null ? `Typically ${formatInt(e.medianDays)} days to a decision` : null,
            e.recent12m !== null ? `${formatInt(e.recent12m)} ${recentLabel}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
        };
      })}
    />
  );
}
