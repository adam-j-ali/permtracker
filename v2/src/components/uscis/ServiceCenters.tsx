import type { ReactNode } from "react";
import { ShareFirstGate } from "@/components/community/ShareFirst";
import { PlaceSteps } from "@/components/community/PlaceSteps";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PremiumSpeedLine } from "@/components/uscis/PremiumSpeed";
import type { SampleCentersDoc } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import type { PremiumSpeedDoc } from "@/lib/premiumSpeed";
import type { StepFigure } from "@/lib/reportedSummary";
import { shareTimelineHref } from "@convex/lib/timelineShareRoads";

const NAMES: Record<string, { name: string; prefix: string }> = {
  NSC: { name: "Nebraska Service Center", prefix: "LIN" },
  TSC: { name: "Texas Service Center", prefix: "SRC" },
};

export interface CenterSummaries {
  today: string;
  centers: Record<string, { cases: number; steps: StepFigure[] }>;
}

/** People's reported times sit behind the same ask as elsewhere, except on a center's own page, where they're the answer. */
function Ask({ on, first, children }: { on: boolean; first: boolean; children: ReactNode }) {
  return on ? <ShareFirstGate shareHref={shareTimelineHref()} ask={first}>{children}</ShareFirstGate> : children;
}

/**
 * The I-140 at each service center, from two sources kept apart: what people reported (a row a kind of premium, never
 * one median over two) and our own checks of that center's receipt numbers.
 */
export function ServiceCenters({ reports, checks, only, premium = null }: { reports: CenterSummaries | null; checks: SampleCentersDoc | null; only?: string; premium?: PremiumSpeedDoc | null }) {
  // `only` is one center under the sources' own code ("TSC" for Texas), on that center's page.
  const codes = (only ? [only] : Object.keys(NAMES)).filter((c) => reports?.centers[c] || checks?.centers[c]?.["I-140"]);
  if (codes.length === 0) return null;
  // The ask stands once, over the first center with reports; it opens both.
  const firstAsk = codes.find((c) => (reports?.centers[c]?.steps ?? []).some((step) => step.n > 0));
  return (
    <PageSection
      id="service-centers"
      title={only ? "I-140s at this center" : "By service center"}
      // On a center's own page it's the answer, so it stands open there.
      foldOnPhone={!only}
      foldLine="USCIS posts no I-140 time for either center on its own."
    >
      <p className="max-w-3xl text-base leading-relaxed">
        {keepWhole(`USCIS no longer posts an I-140 time for ${only ? "this center" : "either center"} on its own. These are people's reports and our own receipt checks, each said apart.`)}
      </p>{" "}
      {/* The 15-day kind's answer: the reports below time national interest waivers, whose premium clock is 45 days. */}
      <PremiumSpeedLine doc={premium} bothCenters className="mt-3 max-w-3xl border-l-4 border-primary bg-tint px-4 py-3 text-base leading-relaxed" />{" "}
      {codes.map((code) => {
        const place = NAMES[code]!;
        const said = reports?.centers[code];
        const seen = checks?.centers[code]?.["I-140"];
        const rows = (said?.steps ?? []).filter((s) => s.n > 0);
        return (
          <div key={code} className="mt-8">
            {only ? null : <h3 className="font-heading text-xl font-bold">{place.name}</h3>}{" "}
            {said && rows.length > 0 ? (
              <div className="mt-3">
                <Ask on={!only} first={code === firstAsk}>
                    <PlaceSteps
                      shareHref={shareTimelineHref()}
                      place={`center:${code}`}
                      today={reports!.today}
                      caption={`I-140 times people reported at the ${place.name}`}
                      rows={rows.map(({ id, label, n, median, p90, windowDays }) => ({ id, label, n, median, p90: p90 ?? null, windowDays }))}
                    />
                </Ask>
              </div>
            ) : null}{" "}
            {seen && seen.total > 0 ? (
              <p className="mt-4 max-w-3xl text-base leading-relaxed">
                <KeepWhole>{`Our receipt checks, ${place.prefix} numbers, as of ${formatAsOf(checks!.as_of)}:`}</KeepWhole>{" "}
                {keepWhole(
                  `of ${formatInt(seen.counted)} I-140s checked, an estimated ${(["approved", "waiting", "denied"] as const)
                    .map((g) => `${formatShareOf(seen[g].estimated, seen.total)} ${g === "waiting" ? "still waiting" : g} (${formatShareOf(seen[g].low, seen.total)} to ${formatShareOf(seen[g].high, seen.total)})`)
                    .join(", ")} of the ${place.prefix} I-140s in the numbers we check.`,
                )}
              </p>
            ) : null}
          </div>
        );
      })}
    </PageSection>
  );
}
