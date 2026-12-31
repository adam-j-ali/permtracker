import { IntentLink } from "@/components/ui/intent-link";

import { ScrollBox } from "@/components/ui/scroll-box";
import { bulletinMonthLabel, CATEGORY_LABEL, COUNTRY_LABEL } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { FAMILY_WHO } from "@/lib/bulletinLines";
import { getBulletinBoard, getFamilyBoard } from "@/lib/db/bulletin";
import type { CountryKey } from "@/lib/perm";
import { softFail } from "@/lib/softRead";

/** The countries the bulletin prints apart, in the order articles list them. */
const COUNTRIES: readonly CountryKey[] = ["worldwide", "mexico", "philippines", "china", "india"];

const CHART_NAME = { finalAction: "final action dates", datesForFiling: "dates for filing" } as const;
type Chart = keyof typeof CHART_NAME;

/**
 * A few rows of the newest visa bulletin, for an article: one row per country and one column per category (or one
 * category's two charts), so they fit a phone. Read from the archive the bulletin pages read, so the article never
 * types a month's cutoffs that the next bulletin replaces. Says so, and links the bulletin page, when the archive
 * can't be read.
 */
export async function BulletinRowsNow({
  categories,
  charts = ["finalAction"],
}: {
  /** Archive codes from one side of the bulletin: ["EB3", "EW3"], or a family line such as ["F2A"]. */
  categories: string[];
  charts?: Chart[];
}) {
  const read = categories.every((category) => category in FAMILY_WHO) ? getFamilyBoard : getBulletinBoard;
  const board = await read().catch(softFail("BulletinRowsNow.board", null));
  const columns = board
    ? categories.flatMap((category) =>
        charts
          .filter((chart) => board[chart].some((c) => c.category === category))
          .map((chart) => {
            const name = CATEGORY_LABEL[category] ?? category;
            return { category, chart, label: charts.length > 1 ? `${name} ${CHART_NAME[chart]}` : name };
          }),
      )
    : [];
  if (!board || columns.length === 0) {
    return (
      <p>
        The newest bulletin&apos;s dates can&apos;t be shown here for the moment.{" "}
        <IntentLink href="/visa-bulletin" className="link">
          The visa bulletin page
        </IntentLink>{" "}
        has them.
      </p>
    );
  }
  const names = charts.map((chart) => CHART_NAME[chart]).join(" and ");
  const title = names.charAt(0).toUpperCase() + names.slice(1);
  const month = bulletinMonthLabel(board.lastMonth);
  const cell = ({ category, chart }: (typeof columns)[number], country: CountryKey) =>
    board[chart].find((c) => c.category === category && c.country === country)?.latest ?? null;
  return (
    <div className="my-6">
      {/* Above the box, never a caption inside it: the button that scrolls the table stood on the link. */}
      <p className="pb-2 text-sm text-muted-foreground">
        {title} in the{" "}
        <IntentLink href="/visa-bulletin" className="link">
          {month} visa bulletin
        </IntentLink>
        , the newest this site holds.
      </p>{" "}
      <ScrollBox cue label={`${title} in the ${month} visa bulletin`} className="overscroll-x-none">
        <table className="w-full border border-border text-sm" aria-label={`${title} in the ${month} visa bulletin`}>
          <thead>
            <tr className="bg-muted">
              <th scope="col" className="border border-border px-4 py-2 text-left font-heading font-bold">
                Country of birth{" "}
              </th>
              {columns.map((column) => (
                <th key={column.label} scope="col" className="border border-border px-4 py-2 text-left font-heading font-bold">
                  {column.label}{" "}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COUNTRIES.map((country) => (
              <tr key={country}>
                <th scope="row" className="border border-border px-4 py-2 text-left font-medium">
                  {COUNTRY_LABEL[country]}{" "}
                </th>
                {columns.map((column) => (
                  <td key={column.label} className="border border-border whitespace-nowrap px-4 py-2 font-mono tabular-nums">
                    {cutoffLabel(cell(column, country))}{" "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
    </div>
  );
}
