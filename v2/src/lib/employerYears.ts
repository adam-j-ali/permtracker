import type { EmployerYear } from "@/lib/db/employerHistory";

/** One year of filings is a single bar, which says nothing the page's own headline doesn't; the chart needs a span. */
export const spansYears = (years: EmployerYear[]) => years.length > 0 && years[years.length - 1]!.fy > years[0]!.fy;
