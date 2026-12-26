import { Fragment } from "react";

import { Tile } from "@/components/numbers/Tile";
import { keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PhonePart } from "@/components/ui/phone-part";
import type { GlanceGroups } from "@/lib/db/programGlance";
import { glanceScale, type GlanceTile } from "@/lib/programGlance";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** Where the bars put a mark: every six months. */
const MARK_MONTHS = 6;

/**
 * "Every program at a glance": one compact tile per program, the employment green card's steps in their order, then
 * every other road, each tile's figure dated and opening the program's own page. A figure that is a typical wait
 * carries a bar, and every bar is drawn on the one scale, so an I-140's months sit beside an I-130's at a glance.
 * The bar repeats the figure in the heading, so it's hidden from screen readers.
 */
export function ProgramGlance({ groups }: { groups: GlanceGroups }) {
  const all = [...groups.road, ...groups.other];
  if (all.length === 0) return null;
  const scale = glanceScale(all);
  const bars = all.some((t) => t.months !== undefined);
  const parts = [
    { id: "glance-road", title: "The employment green card, step by step", tiles: groups.road },
    { id: "glance-other", title: "Every other road", tiles: groups.other },
  ].filter((p) => p.tiles.length > 0);

  return (
    <section aria-labelledby="glance-h" className="mt-16">
      <h2 id="glance-h" className={SECTION_TITLE}>
        Every program at a glance
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        One figure for each program we follow, the newest its source holds, each opening its own page.
        {bars ? " The bars share one scale, with a mark every six months, so the waits compare." : ""}
      </p>{" "}
      {/* On a phone the tiles run one under another, so each program is a tap away; a wider screen shows them all. */}
      <nav aria-label="Jump to a program" className="mt-4 lg:hidden">
        <ul className="flex flex-wrap gap-2">
          {all.map((t) => (
            <Fragment key={t.id}>
              {" "}
              <li>
                <a
                  href={`#${t.id}-h`}
                  className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 text-sm font-semibold hover:border-foreground"
                >
                  {keepWhole(t.program)}
                </a>
              </li>
            </Fragment>
          ))}
        </ul>
      </nav>{" "}
      {parts.map((p) => {
        const heading = (
          <h3 id={p.id} className="font-heading text-xl font-bold">
            {p.title}
          </h3>
        );
        const tiles = (
          <div id={`${p.id}-tiles`} className="mt-4 grid scroll-mt-24 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 [&>*]:min-w-0">
            {p.tiles.map((t) => (
              <Fragment key={t.id}>
                {" "}
                <GlanceCard tile={t} scale={scale} />
              </Fragment>
            ))}
          </div>
        );
        return (
          <Fragment key={p.id}>
            {" "}
            {/* The green card's own steps stay open; the other roads fold, and a jump to one opens them. */}
            {p.id === "glance-other" ? (
              <PhoneFold
                shutOn="both"
                className="mt-8 border-b-2 border-border [&>summary]:py-2"
                title={
                  <hgroup className="min-w-0 flex-1">
                    {heading}{" "}
                    <p className="mt-1 text-base leading-snug text-soft">{`${p.tiles.length} more programs, each with its newest figure.`}</p>
                  </hgroup>
                }
              >
                {tiles}
              </PhoneFold>
            ) : (
              <PhonePart title={p.title} line={roadLine(p.tiles)} className="mt-8 sm:mt-0">
                <div className="mt-8 max-sm:mt-4">
                  <div className="max-sm:sr-only">{heading}</div> {tiles}{" "}
                  {/* A phone takes the steps four at a time; a wider screen shows them all. */}
                  <ListPages listId={`${p.id}-tiles`} total={p.tiles.length} phonePerPage={4} paramKey="steps" noun="steps" />
                </div>
              </PhonePart>
            )}
          </Fragment>
        );
      })}
    </section>
  );
}

/** What the green card's closed part says: its first two figures, each under its program. */
function roadLine(tiles: readonly GlanceTile[]): string {
  const said = tiles.flatMap((t) => (t.figure === undefined ? [] : [`${t.program}: ${t.figure}`])).slice(0, 2);
  return said.length > 0 ? `${said.join(". ")}.` : `${tiles.length} steps, each with its newest figure.`;
}

function GlanceCard({ tile: t, scale }: { tile: GlanceTile; scale: number }) {
  return (
    <Tile
      id={t.id}
      level={4}
      kicker={keepWhole(t.program)}
      figure={t.figure}
      claim={keepWhole(t.claim)}
      sub={t.sub ? keepWhole(t.sub) : undefined}
      foot={t.when ? keepWhole(t.when) : undefined}
      more={{ href: t.href, label: t.label }}
    >
      {t.figure !== undefined && t.months !== undefined ? <WaitScale months={t.months} scale={scale} /> : null}
    </Tile>
  );
}

/** A wait on the section's one scale: the filled part is the wait, each gap in it six months. */
function WaitScale({ months, scale }: { months: number; scale: number }) {
  const width = Math.min(100, Math.max(2, (months / scale) * 100));
  const marks = Math.round(scale / MARK_MONTHS);
  return (
    <div aria-hidden="true" className="relative h-3 bg-background">
      <div className="absolute inset-y-0 left-0 bg-data-info-ink" style={{ width: `${width}%` }} />
      {Array.from({ length: marks - 1 }, (_, i) => (
        <span key={i} className="absolute inset-y-0 w-0.5 bg-tint" style={{ left: `${((i + 1) / marks) * 100}%` }} />
      ))}
    </div>
  );
}
