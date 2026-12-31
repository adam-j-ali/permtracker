import { IntentLink } from "@/components/ui/intent-link";

import { TrendChip } from "@/components/data/FigureRow";
import { NVC_YOURS_HREF, type NvcOwnDay } from "@/lib/nvcOwnDay";

/** Under a case's own NVC answer, on the case page and the home: whether its step is getting faster or slower, and the page. */
export function NvcOwnMore({ own }: { own: NvcOwnDay }) {
  return (
    <>
      {own.trend ? (
        <p className="flex flex-wrap items-center gap-2 text-base">
          <span>{own.key === "cases" ? "Opening new cases:" : "Reviewing documents:"}</span> <TrendChip trend={own.trend} />
        </p>
      ) : null}{" "}
      <IntentLink href={NVC_YOURS_HREF} className="link inline-flex min-h-11 items-center font-semibold">
        Try another day, and see every week
      </IntentLink>
    </>
  );
}
