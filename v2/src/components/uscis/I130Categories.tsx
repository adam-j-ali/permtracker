import { IntentLink } from "@/components/ui/intent-link";

import { BarRows } from "@/components/data/BarRows";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { postedCategoryWords } from "@/lib/postedOffices";
import type { PostedCategory } from "@/lib/uscisPosted";
import { cn } from "@/lib/utils";

/** USCIS's posted categories for an immediate relative (IR) and for a permanent resident's spouse or child (F2A). */
const SIDES = [
  { subtype: "134A-IR", label: "IR: a U.S. citizen's spouse, parent or child under 21" },
  { subtype: "134A-F21", label: "F2A: a permanent resident's spouse or child under 21" },
] as const;

export const IR_F2A_ANCHOR = "ir-or-f2a";

export const IR_F2A_FAQ = {
  q: "Does it matter if I'm an IR or F2A?",
  a: "Yes. An immediate relative (IR: the spouse, parent or child under 21 of a U.S. citizen) always has a visa number available. F2A (the spouse or child under 21 of a permanent resident) is a preference category, so it also waits for its priority date to be current in the visa bulletin. USCIS posts a processing time for each.",
};

/** Said on the pages that count I-130s together, since USCIS's status page can't tell the two apart. */
export function I130CategoryNote({ className }: { className?: string }) {
  return (
    <p className={cn("max-w-3xl text-base leading-relaxed text-soft", className)}>
      <KeepWhole>{"USCIS's status page doesn't show whether an I-130 is IR or F2A, so these counts mix them."}</KeepWhole>{" "}
      <IntentLink href={`/uscis-processing-times/i-130#${IR_F2A_ANCHOR}`} className="link font-bold">
        Why it matters
      </IntentLink>
      .
    </p>
  );
}

/** The I-130 page's answer to IR against F2A: USCIS's posted time and waiting count for each side. */
export function IrOrF2a({
  posted,
  published,
  waiting,
}: {
  posted: readonly PostedCategory[];
  published: string | null;
  waiting: { immediate: number; preference: number; quarterEnd: string } | null;
}) {
  const bars = SIDES.flatMap((side) => {
    const c = posted.find((p) => p.subtype === side.subtype);
    return c && c.max !== null ? [{ key: side.subtype, label: side.label, value: c.max, text: postedCategoryWords(c) }] : [];
  });
  return (
    <PageSection id={IR_F2A_ANCHOR} title="Does it matter if I'm an IR or F2A?" foldOnPhone foldOnWide foldLine="Yes. F2A also waits for its priority date to be current.">
      <p className="mt-3 max-w-3xl text-base leading-relaxed">
        <KeepWhole>
          {"Yes. An immediate relative (IR) always has a visa number available. F2A is a preference category, so it also waits for its priority date to be current in the "}
        </KeepWhole>
        <IntentLink href="/visa-bulletin/family" className="link">
          family visa bulletin
        </IntentLink>
        .
      </p>{" "}
      {bars.length === SIDES.length && published ? (
        <div className="object mt-5 p-4 sm:p-5">
          <p className="mb-3 text-base font-bold">
            <KeepWhole>{`USCIS's posted time to decide the I-130, posted ${formatAsOf(published)}`}</KeepWhole>
          </p>{" "}
          <BarRows inline rows={bars} label="I-130: the months USCIS posts for IR and F2A" />
        </div>
      ) : null}{" "}
      {waiting ? (
        <p className="mt-4 max-w-3xl text-base leading-relaxed">
          <KeepWhole>
            {`Waiting at USCIS on ${formatAsOf(waiting.quarterEnd)}: ${formatInt(waiting.immediate)} I-130s for immediate relatives and ${formatInt(waiting.preference)} in the family preference categories, F2A among them.`}
          </KeepWhole>
        </p>
      ) : null}{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>
          {"USCIS's status page doesn't show the category, so a receipt block mixes IR and F2A. Its approval share counts real cases only, never unused numbers."}
        </KeepWhole>
      </p>
    </PageSection>
  );
}
