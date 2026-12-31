"use client";

/**
 * When an N-400 is likely decided, from the day it was filed and the field office it's at: the office's own line at
 * three speeds it has really worked at (src/lib/n400Line.ts). The day stays on this screen: it isn't saved, sent or
 * put in the address.
 */

import { IntentLink } from "@/components/ui/intent-link";
import { useCallback, useId, useMemo, useState } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { LinePicture } from "@/components/tools/LinePicture";
import { NextTool } from "@/components/tools/NextTool";
import { OfficeByZip } from "@/components/uscis/OfficeByZip";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import { N400Moved } from "@/components/uscis/N400Moved";
import { N400Pair } from "@/components/uscis/N400Pair";
import { SpeedBars } from "@/components/uscis/SpeedBars";
import { FilterCombobox } from "@/components/ui/filter-combobox";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { ShareLine } from "@/components/updates/ShareLine";
import { FIELD_BOX } from "@/lib/fieldBox";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { monthYear } from "@convex/lib/months";
import { estimateN400Line, movedAnswer } from "@/lib/n400Line";
import type { MonthFollowChoice } from "@/lib/monthFollow";
import { countryMonths, n400Place, officeQuarters, WHOLE_COUNTRY, type N400Counts } from "@/lib/n400Offices";
import { aheadWords, answerWords, nearlyAllDecided, rangeWords, sharePicture, shareWords } from "@/lib/n400Words";
import { readerToday } from "@/lib/readerToday";
import { FIELD_OFFICES, N400_OFFICES_PATH, n400OfficeHref, officeByCode, officePlace } from "@/lib/uscisOffices";

/** What a share of the answer records: the office's newest counted month, never the reader's day. */
const SHARED = "n400_line_shared";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** The naturalization offices to pick from, the whole country first. */
const OPTIONS = [
  { value: WHOLE_COUNTRY, label: "The whole country" },
  ...FIELD_OFFICES.map((o) => ({ value: o.code, label: officePlace(o), keywords: o.code })).sort((a, b) => a.label.localeCompare(b.label)),
];

export function N400LineTool({ counts, office, follow }: {
  counts: N400Counts;
  /** The filing month follow (getN400Follow), null while it's closed. */
  follow: MonthFollowChoice | null;
  /** The office a page is about; left out, the reader picks one. */
  office?: string;
}) {
  const ids = { office: useId(), filed: useId(), hint: useId() };
  const [picked, setPicked] = useState(office ?? WHOLE_COUNTRY);
  const [filed, setFiled] = useState("");
  const today = useMemo(() => readerToday(), []);
  const country = useMemo(() => countryMonths(counts.country), [counts.country]);
  const given = DATE_RE.test(filed) && filed <= today;
  const line = useMemo(() => (given ? estimateN400Line(officeQuarters(counts, picked), country, filed) : null), [given, counts, picked, country, filed]);
  const moved = useMemo(() => (line ? movedAnswer(officeQuarters(counts, picked), country, filed) : []), [line, counts, picked, country, filed]);
  const place = n400Place(picked);
  const slug = office ? officeByCode(office)?.slug : null;
  const share = line ? shareWords(line, filed, place, n400OfficeHref(picked) ?? N400_OFFICES_PATH) : null;
  const month = filed.slice(0, 7);
  const tooEarly = given && filed < `${counts.country.first}-01`;
  // A ZIP code's office with no N-400 counts of its own stays the whole country.
  const pickByZip = useCallback((code: string) => setPicked(FIELD_OFFICES.some((o) => o.code === code) ? code : WHOLE_COUNTRY), []);

  return (
    <>
      <div className="object p-5 sm:p-8">
        {office ? null : <OfficeByZip onOffice={pickByZip} className="mb-6" />}{" "}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {office ? null : (
            <div>
              <Label htmlFor={ids.office}>Or pick your field office</Label>{" "}
              <FilterCombobox id={ids.office} noun="field offices" options={OPTIONS} value={picked} onChange={(v) => setPicked(v || WHOLE_COUNTRY)} className={`mt-1.5 w-full ${FIELD_BOX}`} />
            </div>
          )}{" "}
          <div>
            <Label htmlFor={ids.filed}>
              <KeepWhole>{"The day you filed your N-400"}</KeepWhole>
            </Label>{" "}
            <DateInput id={ids.filed} value={filed} maxDate={today} onChange={(e) => setFiled(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
            <p id={ids.hint} className="mt-1 text-sm text-muted-foreground">
              The received date on your receipt notice. It stays on your screen.
            </p>
          </div>
        </div>{" "}
        <div aria-live="polite">
          {tooEarly || (line && nearlyAllDecided(line)) ? (
            <>
              <p className="mt-6 max-w-3xl text-lg leading-relaxed" data-answer="">
                Nearly everyone who filed then has a decision. If yours is still open, check when you can ask USCIS about it.
              </p>{" "}
              <NextTool href="/tools/uscis-case-inquiry">Check when you can ask USCIS</NextTool>
            </>
          ) : line ? (
            <>
              <p className="mt-6 font-heading text-2xl font-bold sm:text-3xl" data-answer="">
                {rangeWords(line)}
              </p>{" "}
              <p className="mt-2 max-w-3xl text-lg leading-relaxed">{answerWords(line, place)}</p>{" "}
              <div className="mt-6 max-w-3xl">
                <SpeedBars speeds={line.speeds} from={line.countedTo} label={`When N-400s filed that day in ${place} are decided, at three speeds`} />
              </div>{" "}
              <p className="mt-4 max-w-3xl text-base leading-relaxed">{aheadWords(line)}</p>{" "}
              {follow?.months.includes(month) ? (
                <MonthFollowForm
                  // A new month picked above starts the form afresh, so it never names the last one.
                  key={month}
                  forms={[follow]}
                  pageMonth={month}
                  source="n400-estimate"
                  intro={`Want one email when USCIS reaches ${monthYear(month)}? It comes when at least half the N-400s filed that month in our sample are decided, across the whole country. Your field office can be months behind or ahead.`}
                  className="mt-6 max-w-3xl border-2 border-border bg-card p-5"
                />
              ) : null}{" "}
              <N400Moved answers={moved} place={place} />{" "}
              <NextTool href="/uscis-case-status">Check your receipt and get an email when it moves</NextTool>{" "}
              {share ? (
                <ShareLine
                  line={share}
                  day={line.countedTo}
                  event={SHARED}
                  quiet
                  apps={false}
                  picture={<LinePicture spec={sharePicture(line, filed, place)} line={share} file={`n400-${filed.slice(0, 7)}`} event={SHARED} day={line.countedTo} />}
                  className="mt-8"
                />
              ) : null}
            </>
          ) : given ? (
            <p className="mt-6 max-w-3xl text-lg leading-relaxed">
              USCIS holds back some of this office&apos;s counts, so its line can&apos;t be worked out. Pick the whole country to see the usual pace.
            </p>
          ) : (
            <p className="mt-6 text-base text-muted-foreground">Put in your day to see when it&apos;s likely decided.</p>
          )}
        </div>{" "}
        {slug ? (
          <p className="mt-4">
            <IntentLink href={`${N400_OFFICES_PATH}?office=${slug}#two-offices`} className="link inline-flex min-h-11 items-center font-bold">
              <KeepWhole>{"Compare this N-400 processing time with another field office"}</KeepWhole>
            </IntentLink>
          </p>
        ) : null}
      </div>{" "}
      {office ? null : (
        <SearchParamsBoundary>
          <N400Pair counts={counts} filed={given ? filed : null} />
        </SearchParamsBoundary>
      )}
    </>
  );
}
