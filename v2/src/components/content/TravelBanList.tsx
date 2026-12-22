import { NewTabLink } from "@/components/ui/new-tab-link";
import { TRAVEL_BAN, TRAVEL_BAN_COUNTRIES, type TravelBanScope } from "@/lib/travelBan";
import { longDate } from "@convex/lib/months";

/** What each scope suspends, in the proclamation's terms. */
const APPLIES: readonly { scope: TravelBanScope; title: string; what: string }[] = [
  { scope: "full", title: "Listed in full", what: "Immigrant visas and every nonimmigrant (temporary) visa are suspended." },
  {
    scope: "partial",
    title: "Listed in part",
    what: "Immigrant visas and B, F, M and J visas (visitors, students and exchange visitors) are suspended. For Turkmenistan, only immigrant visas are.",
  },
];

/**
 * Every country the travel proclamation lists, from the file the case page's caution reads (src/lib/travelBan.ts), so
 * the two can't differ. No list is typed here.
 */
export function TravelBanList() {
  return (
    <div>
      {APPLIES.map(({ scope, title, what }) => {
        const listed = TRAVEL_BAN_COUNTRIES.filter((c) => c.scope === scope).sort((a, b) =>
          a.name.replace(/^the /i, "").localeCompare(b.name.replace(/^the /i, "")),
        );
        return (
          <section key={scope} className="mt-6">
            <h3 className="font-heading text-xl font-bold">{`${title}: ${listed.length} countries`}</h3>{" "}
            <p className="mt-2 text-base leading-relaxed">{what}</p>{" "}
            <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-base sm:grid-cols-2 lg:grid-cols-3">
              {listed.map((c) => (
                <li key={c.code}>
                  {c.name.replace(/^the /i, "The ")} <span className="text-sm text-muted-foreground">{`section ${c.section}`}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}{" "}
      <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
        {`${TRAVEL_BAN.name}, ${TRAVEL_BAN.citation}, in effect since ${longDate(TRAVEL_BAN.effective)}. List checked against the Federal Register on ${longDate(TRAVEL_BAN.checked)}. `}
        <NewTabLink href={TRAVEL_BAN.url} className="min-h-11">
          Read it in the Federal Register
        </NewTabLink>
      </p>
    </div>
  );
}
