import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PendingLink } from "@/components/ui/pending-link";
import { countryName } from "@/lib/cbpEncounters";
import { formatInt } from "@/lib/format";
import { IMMIGRATION_STATES, immigrationStatePath } from "@/lib/immigrationStates";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { SECTION_TITLE } from "@/lib/pageTitle";
import {
  I140_CATEGORY_NAMES,
  I140_PREFERENCES,
  i140PlaceTotals,
  i140Preference,
  i140Quarters,
  i140YearName,
  stateCodeOfPlace,
  type I140PlaceKind,
  type I140PlaceRow,
} from "@/lib/uscisRecords";
import { fiscalYearsOf } from "@convex/lib/months";

export const I140_PLACES_ID = "i140-places";
const SET = "uscis-i140-places";
const SHOWN = 15;
const UNKNOWN = "Unknown";

const nameOf = (place: string, kind: I140PlaceKind): string => (kind === "country" ? countryName(place) : place);

function hrefOf(place: string, kind: I140PlaceKind): string | undefined {
  if (kind === "state") {
    const code = stateCodeOfPlace(place);
    if (code && IMMIGRATION_STATES.includes(code)) return `${immigrationStatePath(code)}#${I140_PLACES_ID}`;
  }
  return searchOn() ? searchRows(SET, { place, place_kind: kind }) : undefined;
}

/** The newest year's petitions received by place, most first, with the year before and those approved under each. */
function placeBars(rows: readonly I140PlaceRow[], kind: I140PlaceKind): BarRow[] {
  const years = fiscalYearsOf(rows);
  const newest = years.at(-1)!;
  const earlier = years.at(-2);
  const before = earlier === undefined ? [] : i140PlaceTotals(rows, earlier, "received", kind);
  const approved = i140PlaceTotals(rows, newest, "approved", kind);
  return i140PlaceTotals(rows, newest, "received", kind)
    .filter((p) => p.place.toLowerCase() !== UNKNOWN.toLowerCase())
    .slice(0, SHOWN)
    .map((p) => {
      const href = hrefOf(p.place, kind);
      const name = nameOf(p.place, kind);
      const b = before.find((x) => x.place === p.place);
      const a = approved.find((x) => x.place === p.place);
      return {
        key: p.place,
        href,
        label: href ? <IntentLink href={href} className="link">{name}</IntentLink> : name,
        sub: [
          a ? `${formatInt(a.total)} approved in ${i140YearName(newest, i140Quarters(rows, newest, "approved", kind))}` : "",
          b && earlier !== undefined ? `${formatInt(b.total)} received in FY${earlier}` : "",
        ].filter(Boolean).join(", "),
        value: p.total,
        text: formatInt(p.total),
        tone: "blue" as const,
      };
    });
}

/** USCIS's I-140s by state and country of birth, on the I-140 trends page. */
export function I140ByPlace({ rows }: { rows: readonly I140PlaceRow[] }) {
  if (!rows.length) return null;
  const newest = fiscalYearsOf(rows).at(-1)!;
  const countries = i140PlaceTotals(rows, newest, "received", "country").filter((p) => p.place !== "UNKNOWN");
  const states = i140PlaceTotals(rows, newest, "received", "state");
  const unstated = states.find((p) => p.place === UNKNOWN);
  const years = fiscalYearsOf(rows).map((y) => `fiscal ${y}`).join(" and ");
  const [first, second] = countries;
  return (
    <section id={I140_PLACES_ID} aria-labelledby={`${I140_PLACES_ID}-title`} className="mt-12">
      <h2 id={`${I140_PLACES_ID}-title`} className={SECTION_TITLE}>
        <KeepWhole>I-140s by country of birth and by state</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {`${first && second
            ? `In fiscal ${newest} USCIS received the most I-140s for people born in ${nameOf(first.place, "country")} (${formatInt(first.total)}), then ${nameOf(second.place, "country")} (${formatInt(second.total)}). `
            : ""}USCIS published these by place for ${years} only.`}
        </KeepWhole>
      </p>{" "}
      <div className="mt-5 grid grid-cols-1 gap-x-10 gap-y-8 [&>*]:min-w-0 lg:grid-cols-2">
        <div>
          <h3 className="font-heading text-lg font-bold">{`Country of birth, fiscal ${newest}`}</h3>{" "}
          <BarRows className="mt-3" rows={placeBars(rows, "country")} label={`I-140s received by the worker's country of birth, fiscal ${newest}`} />
        </div>{" "}
        <div>
          <h3 className="font-heading text-lg font-bold">{`State, fiscal ${newest}`}</h3>{" "}
          <BarRows className="mt-3" rows={placeBars(rows, "state")} label={`I-140s received by the worker's state, fiscal ${newest}`} />{" "}
          {unstated ? (
            <p className="mt-2 text-sm text-muted-foreground">{`${formatInt(unstated.total)} more have no state in USCIS's file.`}</p>
          ) : null}
        </div>
      </div>{" "}
      {searchOn() ? (
        <PendingLink href={searchRows(SET)} className="link mt-3 flex min-h-11 items-center font-bold">
          Every place, category and year in the search, with a CSV
        </PendingLink>
      ) : null}
    </section>
  );
}

/** One state's I-140s: what USCIS received and approved each year, and the newest year by category. */
export function StateI140({ rows, place, inPlace }: { rows: readonly I140PlaceRow[]; place: string; inPlace: string }) {
  const years = fiscalYearsOf(rows);
  if (!years.length) return null;
  const newest = years.at(-1)!;
  const total = (fy: number, m: "received" | "approved") => i140PlaceTotals(rows, fy, m, "state")[0]?.total;
  const [received] = i140PlaceTotals(rows, newest, "received", "state");
  const yearBars: BarRow[] = years.flatMap((fy) =>
    (["received", "approved"] as const).flatMap((m) => {
      const n = total(fy, m);
      const label = `${m === "received" ? "Received" : "Approved"}, ${i140YearName(fy, i140Quarters(rows, fy, m, "state"))}`;
      return n === undefined ? [] : [{ key: `${fy}-${m}`, label, value: n, text: formatInt(n), tone: m === "received" ? ("blue" as const) : ("green" as const) }];
    }),
  );
  const categoryBars: BarRow[] = received
    ? Object.entries(received.byCategory)
        .sort((a, b) => b[1] - a[1])
        .map(([code, n]) => ({ key: code, label: I140_CATEGORY_NAMES[code] ?? code, value: n, text: formatInt(n), tone: "blue" as const }))
    : [];
  return (
    <section id={I140_PLACES_ID} aria-labelledby={`${I140_PLACES_ID}-title`} className="mt-12 max-w-3xl">
      <h2 id={`${I140_PLACES_ID}-title`} className={SECTION_TITLE}>
        <KeepWhole>{`I-140 petitions for people in ${inPlace}`}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed text-soft" data-answer="">
        <KeepWhole>
          {received
            ? `In fiscal ${newest} USCIS received ${formatInt(received.total)} I-140s for people in ${inPlace}. It published these by state for ${years.map((y) => `fiscal ${y}`).join(" and ")} only.`
            : `USCIS published these by state for ${years.map((y) => `fiscal ${y}`).join(" and ")} only.`}
        </KeepWhole>
      </p>{" "}
      <BarRows className="mt-4" rows={yearBars} label={`I-140s received and approved for people in ${inPlace} by fiscal year`} />{" "}
      {categoryBars.length ? (
        <>
          <h3 className="mt-6 font-heading text-lg font-bold">
            <KeepWhole>{`Received by category, ${i140YearName(newest, i140Quarters(rows, newest, "received", "state"))}`}</KeepWhole>
          </h3>{" "}
          <BarRows className="mt-3" rows={categoryBars} label={`I-140s received for people in ${inPlace} by category`} />
        </>
      ) : null}{" "}
      <p className="mt-2 flex flex-wrap gap-x-4">
        {searchOn() ? (
          <PendingLink href={searchRows(SET, { place, place_kind: "state" })} className="link inline-flex min-h-11 items-center font-bold">
            These rows in the search, with a CSV
          </PendingLink>
        ) : null}{" "}
        <IntentLink href={`/tools/i140-trends#${I140_PLACES_ID}`} className="link inline-flex min-h-11 items-center font-bold">
          <KeepWhole>Every state and country of birth</KeepWhole>
        </IntentLink>
      </p>
    </section>
  );
}

/** A visa bulletin line's own I-140s: those received for people born in its country, in its preference. */
export function LineI140({ rows, preference, place, where }: { rows: readonly I140PlaceRow[]; preference: string; place: string; where: string }) {
  const group = I140_PREFERENCES.find((p) => p.id === preference);
  if (!group || !rows.length) return null;
  const years = fiscalYearsOf(rows);
  const found = years.flatMap((fy) => {
    const p = i140PlaceTotals(rows, fy, "received", "country").find((x) => x.place === place);
    return p ? [{ fy, n: i140Preference(p, group.codes) }] : [];
  });
  if (!found.length) return null;
  return (
    <p className="mt-4 max-w-3xl text-base leading-relaxed">
      {keepWhole(
        `USCIS received ${found.map((f) => `${formatInt(f.n)} ${group.label} I-140s in ${i140YearName(f.fy, i140Quarters(rows, f.fy, "received", "country"))}`).join(" and ")} for people born in ${where}.`,
      )}{" "}
      <Link href={`/tools/i140-trends#${I140_PLACES_ID}`} className="link">
        <KeepWhole>Every country and state</KeepWhole>
      </Link>
      .
    </p>
  );
}
