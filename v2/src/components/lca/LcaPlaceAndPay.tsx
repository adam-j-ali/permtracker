import { MapPinIcon, MoneyWavyIcon, ScalesIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { YearlyPayNote } from "@/components/data/YearlyPayNote";
import { offerAbove, type LcaPay } from "@/lib/lcaPay";
import { worksitePhrase } from "@/lib/seasonalDetails";
import { cn } from "@/lib/utils";
import { formatWage } from "@/lib/wageFormat";

/** Where an LCA's job is and what it pays, beside the usual pay for the job there. Only what DOL's file gives. */
export function LcaPlaceAndPay({ pay, className }: { pay: LcaPay; className?: string }) {
  const wage = formatWage(pay.wage, pay.wageUnit);
  const prevailing = formatWage(pay.prevailing, pay.prevailingUnit);
  const place = worksitePhrase(pay.city, pay.county, pay.state);
  const above = offerAbove(pay);
  if (!wage && !prevailing && !place) return null;
  return (
    <div className={className}>
      <FigureRow>
        {wage ? (
          <Figure
            kind="official"
            icon={<MoneyWavyIcon />}
            label="Wage offered"
            value={wage}
            trend={
              above === null
                ? undefined
                : above === 0
                  ? { text: "At the prevailing wage", dir: "level", tone: "neutral" }
                  : { text: `${above}% above the prevailing wage`, dir: "up", tone: "good" }
            }
          />
        ) : null}{" "}
        {prevailing || pay.level ? (
          <Figure
            kind="official"
            icon={<ScalesIcon />}
            label="Prevailing wage"
            value={prevailing ?? `Level ${pay.level}`}
            note={`${prevailing && pay.level ? `Level ${pay.level} of four. ` : ""}The usual pay for this job in this area. The offer can't be lower.`}
          />
        ) : null}{" "}
        {place ? <Figure kind="official" icon={<MapPinIcon />} label="Worksite" value={place} /> : null}
      </FigureRow>{" "}
      <YearlyPayNote wage={pay.wage} unit={pay.wageUnit} />
    </div>
  );
}

/** Said in its place while DOL has published neither. */
export function LcaPayLater({ className }: { className?: string }) {
  return (
    <p className={cn("text-base leading-relaxed", className)}>
      DOL publishes an LCA&apos;s wage and worksite only after deciding it, in a file it puts out every three months. They show here once this LCA is
      in that file.
    </p>
  );
}
