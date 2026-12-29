import { airportBySlug } from "@/lib/airportWaits";
import { getAirportDays } from "@/lib/db/airportWaits";

// Daily, as the airport pages refresh.
export const revalidate = 86400;

/** Built on the first ask. */
export function generateStaticParams() {
  return [];
}

const NOINDEX = { "X-Robots-Tag": "noindex" };

/**
 * One airport's held days of one weekday (0 is Sunday), each with its arrival hours, for the date box on the airport's
 * page. The box asks by weekday alone, so the date a reader types stays in their browser. A failed read answers 503,
 * never an empty list.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ airport: string; weekday: string }> }): Promise<Response> {
  const { airport, weekday } = await params;
  const known = airportBySlug(airport);
  if (!known || !/^[0-6]$/.test(weekday)) return Response.json({ error: "No such airport or day." }, { status: 404, headers: NOINDEX });
  try {
    const days = await getAirportDays(known.code, Number(weekday));
    if (!days) throw new Error("airport days aren't loaded");
    return Response.json({ days }, { headers: NOINDEX });
  } catch {
    return Response.json({ error: "The past days couldn't be read." }, { status: 503, headers: NOINDEX });
  }
}
