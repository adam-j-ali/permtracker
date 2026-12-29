import { ArticleFigure } from "@/components/content/ArticleFigure";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { CASE_STATUS_FILL, type CaseStatusTint } from "@/lib/statusTone";
import { TRAVEL_BAN, TRAVEL_BAN_COUNTRIES, type TravelBanScope } from "@/lib/travelBan";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

/** What each scope suspends, in the proclamation's terms. */
export const APPLIES: readonly { scope: TravelBanScope; title: string; what: string; tint: CaseStatusTint }[] = [
  { scope: "full", title: "Listed in full", what: "Immigrant visas and every nonimmigrant (temporary) visa are suspended.", tint: "bad" },
  {
    scope: "partial",
    title: "Listed in part",
    what: "Immigrant visas and B, F, M and J visas (visitors, students and exchange visitors) are suspended.",
    tint: "wait",
  },
];

/**
 * Every country the travel proclamation lists, from the file the case page's caution reads (src/lib/travelBan.ts), so
 * the two can't differ. No list is typed here.
 */
export function TravelBanList() {
  return (
    <ArticleFigure
      note={
        <>
          {`The number after each country is its section. ${TRAVEL_BAN.name}, ${TRAVEL_BAN.citation}, in effect since ${longDate(TRAVEL_BAN.effective)}. List checked against the Federal Register on ${longDate(TRAVEL_BAN.checked)}. `}
          <NewTabLink href={TRAVEL_BAN.url} className="min-h-11">
            Read it in the Federal Register
          </NewTabLink>
        </>
      }
    >
      <div className="space-y-5">
        {APPLIES.map(({ scope, title, what, tint }) => {
          const listed = TRAVEL_BAN_COUNTRIES.filter((c) => c.scope === scope).sort((a, b) =>
            a.name.replace(/^the /i, "").localeCompare(b.name.replace(/^the /i, "")),
          );
          return (
            <section key={scope} className="border-2 border-foreground bg-card">
              <div className={cn("border-b-2 border-foreground p-3 sm:px-4", CASE_STATUS_FILL[tint])}>
                <h3 className="font-heading text-xl font-bold leading-snug">{`${title}: ${listed.length} countries`}</h3>{" "}
                <p className="mt-1 text-base leading-snug">{scope === "partial" ? `${what} For Turkmenistan, only immigrant visas are.` : what}</p>
              </div>{" "}
              <ul className="flex flex-wrap gap-1.5 p-3 text-base leading-snug sm:p-4">
                {listed.map((c) => (
                  <li key={c.code} className="border border-border px-2 py-1">
                    {c.name.replace(/^the /i, "The ")} <span className="text-sm text-muted-foreground">{c.section}</span>{" "}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </ArticleFigure>
  );
}
