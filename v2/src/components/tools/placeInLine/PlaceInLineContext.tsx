"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { OwnLines } from "@/components/search/OwnLines";
import { FilingDateFinder, PERM_FILED_LINES } from "@/components/tools/FilingDateFinder";
import { Label } from "@/components/ui/label";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { LINE_COUNTRIES, LINE_COUNTRY_LABEL } from "@/lib/greenCardLine";
import type { CountryKey } from "@/lib/perm";
import { PLACE_SECTION, parsePlaceQuery, placeLineName, writePlaceQuery, type PlaceSelection } from "@/lib/placeInLine";
import { cn } from "@/lib/utils";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * The one selection the place-in-line page's parts share: a category, a country and a priority date, asked once at
 * the top. Each tool on the page (the bulletin check, the people ahead, the I-485s ahead) reads it from here and hides
 * its own boxes; on any other page, or framed alone as an embed outside this page, a tool keeps its own.
 */

export interface PlaceInLineValue extends PlaceSelection {
  categories: readonly string[];
  set: (patch: Partial<PlaceSelection>) => void;
}

const PlaceInLineContext = createContext<PlaceInLineValue | null>(null);

/** The shared selection on the place-in-line page; null anywhere else. */
export function usePlaceInLine(): PlaceInLineValue | null {
  return useContext(PlaceInLineContext);
}

export function PlaceInLineProvider({ categories, children }: { categories: readonly string[]; children: ReactNode }) {
  const [sel, setSel] = useState<PlaceSelection>(() => ({
    category: categories.includes("EB2") ? "EB2" : (categories[0] ?? "EB2"),
    country: "india",
    priorityDate: "",
  }));
  // The address is written only after the reader changes something, so a shared link (the I-485 page's year and
  // month among them) stays as it came until then.
  const [touched, setTouched] = useState(false);

  // Read after mount, so the page stays static: a server read of searchParams would render it per visit.
  useEffect(() => {
    const asked = parsePlaceQuery(new URLSearchParams(window.location.search), categories);
    if (Object.keys(asked).length > 0) setSel((s) => ({ ...s, ...asked }));
  }, [categories]);

  useEffect(() => {
    if (!touched) return;
    const next = writePlaceQuery(new URLSearchParams(window.location.search), sel).toString();
    if (next === window.location.search.replace(/^\?/, "")) return;
    window.history.replaceState(null, "", `${window.location.pathname}?${next}${window.location.hash}`);
  }, [touched, sel]);

  const set = useCallback((patch: Partial<PlaceSelection>) => {
    setSel((s) => ({ ...s, ...patch }));
    setTouched(true);
  }, []);
  const value = useMemo(() => ({ ...sel, categories, set }), [sel, categories, set]);
  return <PlaceInLineContext.Provider value={value}>{children}</PlaceInLineContext.Provider>;
}

/** What each category is called in the page's box. The religious workers line is USCIS's inventory's alone. */
const CATEGORY_LABEL: Record<string, string> = {
  EB1: "EB-1 (priority workers)",
  EB2: "EB-2 (advanced degree)",
  EB3: "EB-3 (skilled and professional)",
  EW3: "EB-3 Other Workers",
  EB4: "EB-4 (special immigrants)",
  CRW: "EB-4 religious workers",
  EB5: "EB-5 unreserved",
  EB5R: "EB-5 rural",
  EB5HU: "EB-5 high unemployment",
  EB5I: "EB-5 infrastructure",
};

const SELECT_CLASS =
  `mt-2 block w-full ${FIELD_BOX}`;

/**
 * The three boxes the whole page answers from. Signed in, the lines on the person's own saved cases come first, each
 * a tap that fills all three.
 */
export function PlaceInLineForm({ className }: { className?: string }) {
  const linked = usePlaceInLine();
  const uid = useId();
  if (!linked) return null;
  return (
    <div className={className}>
      <OwnLines
        className="mb-4"
        categories={linked.categories}
        isPicked={(l) => l.category === linked.category && l.country === linked.country && (l.priorityDate ?? "") === linked.priorityDate}
        onPick={(l) => linked.set({ category: l.category, country: l.country, ...(l.priorityDate ? { priorityDate: l.priorityDate } : {}) })}
      />{" "}
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <Label htmlFor={`${uid}-category`} className="text-sm font-bold">
            Category
          </Label>
          <select
            id={`${uid}-category`}
            value={linked.category}
            onChange={(e) => linked.set({ category: e.target.value })}
            className={SELECT_CLASS}
          >
            {linked.categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c] ?? c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor={`${uid}-country`} className="text-sm font-bold">
            Country of birth
          </Label>
          <select
            id={`${uid}-country`}
            value={linked.country}
            onChange={(e) => linked.set({ country: e.target.value as CountryKey })}
            className={SELECT_CLASS}
          >
            {LINE_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {LINE_COUNTRY_LABEL[c]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor={`${uid}-pd`} className="text-sm font-bold">
            Priority date
          </Label>
          {/* Shared DateInput: it carries min-w-0, which keeps a date field inside its grid track on iOS. */}
          <DateInput id={`${uid}-pd`} value={linked.priorityDate} onChange={(e) => linked.set({ priorityDate: e.target.value })} className="mt-2" />
        </div>
      </div>{" "}
      {PERM_FILED_LINES.has(linked.category) ? (
        <FilingDateFinder className="mt-4" date={linked.priorityDate} onDate={(d) => linked.set({ priorityDate: d })} source="place-in-line" />
      ) : null}
    </div>
  );
}

/**
 * Under a tool's heading on the shared page: the line and date it's answering for, and the way back to the boxes. A
 * reader who arrives at a section (an old address forwards to one) sees what it's showing before its figures. The line
 * and date are named once on the page, so the other sections carry only the way back (`linkOnly`).
 */
export function PlaceSelectionNote({ className, linkOnly = false }: { className?: string; linkOnly?: boolean }) {
  const linked = usePlaceInLine();
  if (!linked) return null;
  return (
    <p className={cn("text-base leading-relaxed text-soft", className)}>
      {linkOnly ? null : (
        <>
          For {keepWhole(placeLineName(linked.category, linked.country))}
          {linked.priorityDate ? `, priority date ${formatAsOf(linked.priorityDate) ?? linked.priorityDate}.` : ", with no priority date yet."}{" "}
        </>
      )}
      <a href={`#${PLACE_SECTION.form}`} className="link inline-flex min-h-11 items-center font-semibold">
        Change the line or the date
      </a>
    </p>
  );
}
