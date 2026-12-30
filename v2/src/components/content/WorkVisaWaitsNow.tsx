import { IntentLink } from "@/components/ui/intent-link";

import { waitRow } from "@/components/consular/waitRow";
import { ArticleFigure } from "@/components/content/ArticleFigure";
import { BarRows } from "@/components/data/BarRows";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { softFail } from "@/lib/softRead";
import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { countryWaits, longestWait, workWaits } from "@/lib/visaWaits";
import { longDate } from "@convex/lib/months";

/**
 * One country's consulates and how long each one's next work-visa interview is, from the newest table State printed,
 * so an article never types a wait that changes monthly. Without the table it points at the page that keeps it.
 */
export async function WorkVisaWaitsNow({ country }: { country: string }) {
  const [data, followOpen] = await Promise.all([
    getVisaWaits().catch(softFail("WorkVisaWaitsNow.getVisaWaits", null)),
    queryStatic(api.postedAlerts.visaWaitOpen, {}, 86400).catch(softFail("WorkVisaWaitsNow.followOpen", false)),
  ]);
  const reading = data?.readings.at(-1);
  const work = workWaits(data?.newest ?? []);
  const cells = countryWaits(work, country);
  const all = (
    <IntentLink href="/visa-wait-times" className="link">
      Every consulate&apos;s wait
    </IntentLink>
  );
  if (!reading || cells.length === 0) return <p>{all}</p>;
  // Drawn against every consulate's longest wait, as the waits page draws it.
  const longest = longestWait(work);
  const names = work.map((c) => c.post);
  const label = `The next work visa interview in ${country}`;
  return (
    <ArticleFigure
      boxed
      note={
        <>
          {`The State Department's table, as it updated it on ${longDate(reading)}. A month is 30 days. `}
          {all}
          {followOpen ? (
            <>
              {" "}
              <IntentLink href="/visa-wait-times#follow" className="link">
                Email me when one changes
              </IntentLink>
            </>
          ) : null}
        </>
      }
    >
      <p className="text-base font-semibold">{label}</p>{" "}
      <BarRows className="mt-3" label={label} max={longest} rows={cells.map((c) => waitRow(c, longest, reading, names))} />
    </ArticleFigure>
  );
}
