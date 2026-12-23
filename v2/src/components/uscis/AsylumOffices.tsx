import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatShare } from "@/lib/format";

/**
 * How USCIS's asylum offices decided the I-589s they finished in a quarter. The workbook's own notes say what each
 * column holds (quarterly_all_forms, the I-589's footnote, the same in every quarter from FY2024 Q1): applications filed
 * with USCIS only, "denied" includes the ones sent to an immigration judge, and dismissals and other endings are in the
 * total alone.
 */
export function AsylumOffices({ quarter, granted, refused, completed }: { quarter: string; granted: number; refused: number; completed: number }) {
  const decided = granted + refused;
  if (decided <= 0) return null;
  const other = completed - decided;
  return (
    <PageSection id="asylum-offices" title="How asylum offices decided">
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`In ${quarter}, USCIS granted asylum in ${formatShare(granted / decided)} of the I-589s it decided: it granted ${formatInt(granted)}, and denied ${formatInt(refused)} or sent them to an immigration judge.${
            other > 0 ? ` Another ${formatInt(other)} ended some other way, such as a dismissal, and aren't in that share.` : ""
          }`}
        </KeepWhole>
      </p>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        USCIS counts a case sent to a judge as denied and doesn&apos;t publish the two apart. The judge holds a new hearing and makes a
        separate decision.
      </p>
    </PageSection>
  );
}
