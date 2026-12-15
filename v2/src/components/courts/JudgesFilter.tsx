/**
 * Judges by the cases before them, on /immigration-judges and each court's page: a nationality, whether the person had
 * a representative, and a fiscal year, sent as a plain GET to the court decisions search grouped by judge
 * (/immigration-courts/explore, src/lib/search/courts.ts), which counts each judge's decisions for just those cases
 * from EOIR's decision counts. A court's page sends its own court too. No script needed: the address is the search.
 */
import { buttonVariants } from "@/components/ui/button";
import { COURTS_PATH } from "@/lib/eoirCourts";
import { COURT_PARAM, GROUP_PARAM, countryTitle, type CourtName } from "@/lib/search/courts";

const FIELD =
  "mt-1 block min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base font-normal focus:outline-none focus:ring-2 focus:ring-primary";

/** The nationalities the decision counts hold, by the name a person reads, in name order; codes no lookup names left out. */
export function nationalityChoices(names: readonly CourtName[]): { code: string; label: string }[] {
  return names
    .filter((n) => n.dim === "nationality" && n.code && n.name)
    .map((n) => ({ code: n.code, label: countryTitle(n.name!) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function JudgesFilter({
  nationalities,
  years,
  fy,
  court,
  className,
}: {
  nationalities: readonly { code: string; label: string }[];
  /** The fiscal years the counts hold. */
  years: readonly string[];
  /** The newest full fiscal year, picked first. */
  fy: number;
  /** A court's page: its code, sent with the rest. */
  court?: string;
  className?: string;
}) {
  return (
    <form method="get" action={`${COURTS_PATH}/explore`} className={`object p-5 sm:p-6 ${className ?? ""}`}>
      <input type="hidden" name={GROUP_PARAM} value="judge" />
      {court ? <input type="hidden" name={COURT_PARAM.court} value={court.trim().toUpperCase()} /> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <label className="block text-sm font-bold">
          Nationality
          <select name={COURT_PARAM.nationality} defaultValue="" className={FIELD}>
            <option value="">Every nationality</option>
            {nationalities.map((n) => (
              <option key={n.code} value={n.code}>
                {n.label}
              </option>
            ))}
          </select>
        </label>{" "}
        <label className="block text-sm font-bold">
          Representation
          <select name={COURT_PARAM.represented} defaultValue="" className={FIELD}>
            <option value="">With or without a representative</option>
            <option value="yes">With a representative</option>
            <option value="no">Without a representative</option>
          </select>
        </label>{" "}
        <label className="block text-sm font-bold">
          Fiscal year
          <select name={COURT_PARAM.fy} defaultValue={String(fy)} className={FIELD}>
            {[...years].sort().reverse().map((y) => (
              <option key={y} value={y}>
                {`FY${y}`}
              </option>
            ))}
            <option value="">{`All ${years.length} years`}</option>
          </select>
        </label>
      </div>{" "}
      <div className="mt-4">
        <button type="submit" className={buttonVariants()}>
          Show the judges
        </button>
      </div>
    </form>
  );
}
