import Link from "next/link";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { getLcaBoardReads } from "@/lib/db/lcaBoard";
import { getSeasonalBoardReads } from "@/lib/db/seasonalBoard";
import { getDayDecisions, getDecisionDays } from "@/lib/db/uscisDecisions";
import { formatInt } from "@/lib/format";
import { lcaDays, lcaReadAt, lcaToday } from "@/lib/lcaBoard";
import { h2aShortFrom, seasonalDayOf, seasonalDays, seasonalReading } from "@/lib/seasonalBoard";
import { softFail } from "@/lib/softRead";
import { dayName } from "@/lib/todaySoFar";
import { easternDay } from "@convex/lib/time";

const LINK = "link inline-flex min-h-11 items-center text-sm font-bold";

/**
 * The newest whole day outside PERM on /today: LCAs, H-2 and CW-1 filings, and USCIS decisions, each read and dated by
 * its own board's rules, so a card never disagrees with the page it links. A read that fails or holds no whole day
 * leaves its card out.
 */
export async function OtherDays({ className }: { className?: string }) {
  const [lca, seasonal, uscis] = await Promise.all([
    lcaCard().catch(softFail("today/OtherDays.lca", null)),
    seasonalCard().catch(softFail("today/OtherDays.seasonal", null)),
    uscisCard().catch(softFail("today/OtherDays.uscis", null)),
  ]);
  const cards = [lca, seasonal, uscis].filter((c) => c !== null);
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="other-days" className={className}>
      <h2 id="other-days" className="font-heading text-2xl font-bold">
        The newest whole day elsewhere
      </h2>{" "}
      <FigureRow className="mt-6">
        {cards.map((c) => (
          <Figure
            key={c.href}
            kind="measured"
            label={c.label}
            value={formatInt(c.count)}
            note={c.note}
            more={
              <Link href={c.href} className={LINK}>
                {c.link}
              </Link>
            }
          />
        ))}
      </FigureRow>
    </section>
  );
}

async function lcaCard() {
  // No filing days: the card needs the decisions alone.
  const reads = await getLcaBoardReads(null);
  const asOf = lcaReadAt(reads.asOf, reads.moves);
  const last = lcaToday(lcaDays(reads.moves, asOf === null ? null : easternDay(asOf)), asOf, reads.now).last;
  if (!last) return null;
  return {
    label: `LCAs decided ${dayName(last.date)}`,
    count: last.total,
    note: `${formatInt(last.certified)} certified, by our check of DOL.`,
    href: "/lca-cases",
    link: "The H-1B LCA board",
  };
}

async function seasonalCard() {
  const reads = await getSeasonalBoardReads();
  const short = h2aShortFrom(reads.filed);
  const readDay = reads.asOf === null ? null : seasonalDayOf(reads.asOf);
  // The board's own "all" program: H-2A applications are left out while our check runs short of them.
  const days = seasonalDays(reads.moves, "all", readDay, short ? [{ code: "H-300", from: short }] : []);
  const last = seasonalReading(days, reads.asOf, reads.now).last;
  if (!last) return null;
  return {
    label: `H-2 and CW-1 decided ${dayName(last.date)}`,
    count: last.total,
    note: `${formatInt(last.certified)} certified, ${formatInt(last.wage)} wage requests decided.${short ? " Most H-2A applications are left out." : ""}`,
    href: "/seasonal-cases",
    link: "The seasonal visa board",
  };
}

async function uscisCard() {
  const today = easternDay();
  // Newest first; the day in progress isn't whole.
  const day = (await getDecisionDays()).find((d) => d < today);
  if (!day) return null;
  const decisions = await getDayDecisions(day);
  return {
    label: `USCIS decided ${dayName(day)}`,
    count: decisions.length,
    note: "Cases in our sample. A day's count can grow for two days.",
    href: `/uscis-decisions?day=${day}`,
    link: "That day's USCIS decisions",
  };
}
