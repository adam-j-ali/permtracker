"use client";

import { Fragment, useCallback, useMemo, useState } from "react";
import { CheckIcon, CopyIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";

import { BADGE_THEMES, type BadgeSpec, type BadgeStyle, type BadgeTheme } from "@/lib/badge";
import { renderBadge, renderUnavailable } from "@/lib/badgeRender";
import { choiceVariants } from "@/components/ui/choice";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { hasEveryWord } from "@/lib/fuzzy";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

/**
 * The catalogue: pick a shape, a theme and a snippet format once, and every
 * badge on the page answers to it.
 *
 * WHY THE CONTROLS ARE SHARED RATHER THAN PER BADGE. The page this replaces
 * printed a Markdown block AND an HTML block under each of three badges - six
 * code walls, and a page that was almost entirely chrome for copying. Thirty-
 * nine badges that way is unreadable. None of these three choices is a
 * property of WHICH badge you want; they are properties of where you are
 * pasting it and what your page looks like. So they are one set of controls,
 * and each badge keeps only what is specific to it: the picture, what the
 * number means, and one line to copy.
 *
 * Every preview is the SAME SVG the route serves, drawn inline by the route's
 * own renderer from the figures the page read once. Not `<img src="/badge/...">`:
 * that would be a request per badge per variant, and it would let the preview
 * drift from the real thing. The rows carry the figures, never the drawings:
 * every shape in both themes came to more than half the page.
 */

export type SnippetFormat = "markdown" | "html" | "url";

interface BadgeVariant {
  style: BadgeStyle;
  /** The rendered SVG, exactly as the route serves it. */
  svg: string;
  /** The path segment for this variant, e.g. `perm-queue.card.light`. */
  path: string;
}

export interface BadgeRow {
  kind: string;
  group: string;
  label: string;
  meaning: string;
  href: string;
  /** The figure to draw, or null when nothing was published for it. */
  spec: BadgeSpec | null;
  /** Its publisher stopped printing it and there's no figure: last in its group, off the wall. */
  stopped?: boolean;
  /** The shapes offered, in order, for the picker to fall back through. */
  styles: BadgeStyle[];
}

const FORMATS: { id: SnippetFormat; label: string; hint: string }[] = [
  { id: "markdown", label: "Markdown", hint: "READMEs, GitHub and Reddit" },
  { id: "html", label: "HTML", hint: "a web page or a forum signature" },
  { id: "url", label: "Image URL", hint: "Notion, Slack, anywhere that takes a link" },
];

const STYLE_LABELS: Record<BadgeStyle, string> = {
  shield: "Strip",
  card: "Card",
  bar: "Share of pending",
};

/** The site's own order: DOL, USCIS, State, then the record. A group not named here comes after, as listed. */
const GROUP_ORDER = ["DOL queues", "Where cases sit", "USCIS", "Visa bulletin", "Dates for filing", "State Department", "Immigration courts", "The record"];

/** One example per group of a page a badge fits. */
const GROUP_USE: Record<string, string> = {
  "DOL queues": "Fits on a law firm's PERM page, under the section on processing times.",
  "Where cases sit": "Fits in a forum signature or a post about your own case's stage.",
  USCIS: "Fits on a page that explains the I-140 or I-485 wait.",
  "Visa bulletin": "Fits in the README of a tool that checks priority dates, or beside a firm's bulletin update.",
  "Dates for filing": "Fits beside a note on whether this month's filing chart may be used.",
  "State Department": "Fits on a page about getting the visa at a consulate.",
  "Immigration courts": "Fits in an article about court backlogs.",
  "The record": "Fits in an article or a README that cites a count.",
};

/** How many badges a group shows on a phone before the rest fold away. */
const PHONE_FIRST = 4;

const STYLE_HINTS: Record<BadgeStyle, string> = {
  shield: "The 20px strip. Sits inline next to text.",
  card: "The figure large, with who published it and when.",
  bar: "The count, and how much of everything pending it is.",
};

/** One shape of one badge, drawn. */
function variantOf(row: BadgeRow, style: BadgeStyle, theme: BadgeTheme): BadgeVariant {
  return {
    style,
    path: `${row.kind}.${style}.${theme}`,
    svg: row.spec ? renderBadge(row.spec, style, theme) : renderUnavailable(row.kind, style, theme),
  };
}

function snippet(row: BadgeRow, v: BadgeVariant, format: SnippetFormat, origin: string): string {
  const src = `${origin}/badge/${v.path}.svg`;
  const page = `${origin}${row.href}`;
  if (format === "url") return src;
  if (format === "html") return `<a href="${page}"><img src="${src}" alt="${row.label}, from PERM Tracker"></a>`;
  return `[![${row.label}](${src})](${page})`;
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={choiceVariants({ on: active })}
    >
      {children}{" "}
    </button>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      setTimeout(() => setState("idle"), 2000);
    } catch {
      // Clipboard access can be refused: an insecure origin, a permission
      // policy, an older browser. Say so rather than showing a success that
      // did not happen. The snippet is selectable either way.
      setState("failed");
      setTimeout(() => setState("idle"), 4000);
    }
  }, [text]);

  return (
    <button
      type="button"
      onClick={copy}
      className={buttonVariants({ variant: "outline", size: "default", className: "shrink-0" })}
    >
      {state === "copied" ? <CheckIcon size={16} weight="bold" aria-hidden="true" /> : <CopyIcon size={16} weight="bold" aria-hidden="true" />}
      {state === "copied" ? "Copied" : state === "failed" ? "Select the line to copy" : "Copy"}
    </button>
  );
}

/**
 * A group whose labels read "<category> <place>" (the visa bulletin's EB1 to
 * EB3 by country) as one matrix: categories down, places across, each cell the
 * badge itself. Picking a cell fills ONE copy line under the matrix. As cards,
 * fifteen badges repeated one sentence fifteen times and ran a phone past
 * 5,000 px; the matrix says it once and keeps the grid the data already has.
 * Null when the labels don't split cleanly, so the caller falls back to cards.
 */
function matrixOf(rows: BadgeRow[]): { cats: string[]; places: string[]; at: (c: string, p: string) => BadgeRow | null } | null {
  const parts = rows.map((r) => {
    const m = /^(\S+)\s+(.+)$/.exec(r.label);
    return m ? { row: r, cat: m[1]!, place: m[2]! } : null;
  });
  if (parts.some((p) => p === null) || rows.length < 6) return null;
  const ok = parts as { row: BadgeRow; cat: string; place: string }[];
  const cats = [...new Set(ok.map((p) => p.cat))];
  const places = [...new Set(ok.map((p) => p.place))];
  // Only a real grid: at least two of each, and most cells filled.
  if (cats.length < 2 || places.length < 2 || ok.length < cats.length * places.length * 0.75) return null;
  return {
    cats,
    places,
    at: (c, p) => ok.find((x) => x.cat === c && x.place === p)?.row ?? null,
  };
}

function MatrixGroup({
  rows,
  variantFor,
  format,
  origin,
  theme,
}: {
  rows: BadgeRow[];
  variantFor: (row: BadgeRow) => BadgeVariant;
  format: SnippetFormat;
  origin: string;
  theme: BadgeTheme;
}) {
  const grid = matrixOf(rows)!;
  const [picked, setPicked] = useState(rows[0]!.kind);
  // The family categories sit under their own row, shut until asked for.
  const [familyOpen, setFamilyOpen] = useState(false);
  const family = grid.cats.filter((c) => c.startsWith("F"));
  const work = grid.cats.filter((c) => !c.startsWith("F"));
  const folds = family.length > 0 && work.length > 0;
  const row = rows.find((r) => r.kind === picked) ?? rows[0]!;
  const code = snippet(row, variantFor(row), format, origin);
  const ground = theme === "dark" ? "bg-black" : "bg-white";
  return (
    <div className="mt-5 border-border bg-card border">
      <p className="border-b-2 border-border p-4 text-sm leading-relaxed text-soft">
        {`The final action cutoff the State Department published for each category and country. A priority date earlier than its cutoff has a visa number available. Pick a badge for its line.`}
      </p>{" "}
      <div className="relative overflow-x-auto overscroll-x-none">
        {/* Fixed columns, and each badge scales down to its cell (the SVGs
            carry a viewBox), so five places fit a desktop column; below that a
            strip would shrink past reading, so each category's badges stack. */}
        <table className="w-full table-fixed border-collapse text-sm max-lg:block lg:min-w-[44rem]">
          <caption className="sr-only">{`Visa bulletin badges by category and country. Pick one to copy its line.`}</caption>
          <thead className="max-lg:hidden">
            <tr className="border-b-2 border-border">
              <th scope="col" className="w-24 p-3 text-left font-heading font-bold">Category{" "}</th>
              {grid.places.map((place) => (
                <th key={place} scope="col" className="p-3 text-left font-heading font-bold">
                  {`${place.charAt(0).toUpperCase()}${place.slice(1)} `}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="max-lg:block">
            {(folds ? [...work, ...family] : grid.cats).map((cat) => (
              <Fragment key={cat}>
              {folds && cat === family[0] ? (
                <tr className="border-b-2 border-border max-lg:block">
                  <th scope="row" colSpan={grid.places.length + 1} className="p-2 text-left max-lg:block">
                    <button
                      type="button"
                      aria-expanded={familyOpen}
                      onClick={() => setFamilyOpen((o) => !o)}
                      className={buttonVariants({ variant: "outline" })}
                    >
                      Family categories
                    </button>
                  </th>
                </tr>
              ) : null}
              <tr className="border-b-2 border-border last:border-b-0 max-lg:grid max-lg:grid-cols-2 sm:max-lg:grid-cols-3 max-lg:[&>*]:min-w-0" hidden={folds && !familyOpen && cat.startsWith("F")}>
                <th scope="row" className="p-3 text-left font-heading text-base font-bold max-lg:col-span-full max-lg:block max-lg:pb-1">
                  {cat}{" "}
                </th>
                {grid.places.map((place) => {
                  const cell = grid.at(cat, place);
                  const cv = cell ? variantFor(cell) : null;
                  if (!cell || !cv) {
                    return (
                      <td key={place} className="p-3 text-muted-foreground max-lg:block max-lg:py-2">
                        <span className="lg:hidden">{`${place.charAt(0).toUpperCase()}${place.slice(1)}: `}</span>
                        {"Not published "}
                      </td>
                    );
                  }
                  const on = cell.kind === row.kind;
                  return (
                    <td key={place} className="p-2 max-lg:block max-lg:py-1">
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPicked(cell.kind)}
                        className={
                          `flex min-h-11 w-full items-center justify-center border-2 px-1.5 py-2 [&_svg]:h-auto [&_svg]:max-w-full max-sm:[&_svg]:w-full border-border ${ground} ` +
                          (on ? "border-primary outline outline-2 outline-offset-2 outline-primary" : "border-border")
                        }
                      >
                        {/* The button is named by its label alone, and the
                            badge's own words stay out of the name: a name that
                            leaves out visible text fails WCAG 2.5.3. */}
                        {/* Our own string from the renderer; the trailing space
                            keeps one cell's words off the next. */}
                        <span className="sr-only"><KeepWhole>{`${cell.label} `}</KeepWhole></span>{" "}
                        <span aria-hidden="true" className="contents" dangerouslySetInnerHTML={{ __html: `${cv.svg} ` }} />
                      </button>{" "}
                    </td>
                  );
                })}
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>{" "}
      <div className="flex flex-col gap-2 border-t-2 border-border p-4 sm:flex-row sm:items-stretch [&>*]:min-w-0">
        <p className="shrink-0 self-center font-heading text-base font-bold sm:w-40">{keepWhole(row.label)}</p>{" "}
        <pre
          role="region"
          aria-label={`${row.label} code`}
          tabIndex={0}
          className="flex-1 overflow-x-auto whitespace-nowrap bg-tint px-3 py-2.5 font-mono text-sm leading-relaxed border-2 border-border"
        >
          <code>{code}</code>
        </pre>{" "}
        <CopyButton text={code} />
      </div>
    </div>
  );
}

/**
 * A group of badges as its own picker: the badges themselves, two across on a phone, and under them what the picked one
 * means with its one line to copy. Every badge's words are in the page (the panels not picked are hidden), so a search
 * engine and the page's own text hold them all. As cards, each repeating a paragraph and a code box, a group ran screens
 * of words past the pictures.
 */
function PickerGroup({
  rows,
  variantFor,
  style,
  format,
  origin,
  theme,
  searching,
}: {
  searching: boolean;
  rows: BadgeRow[];
  variantFor: (row: BadgeRow) => BadgeVariant;
  style: BadgeStyle;
  format: SnippetFormat;
  origin: string;
  theme: BadgeTheme;
}) {
  const shown = [...rows].sort((a, b) => Number(Boolean(a.stopped)) - Number(Boolean(b.stopped)));
  const gone = shown.filter((r) => r.stopped).map((r) => r.label);
  const [chosen, setPicked] = useState(shown[0]?.kind);
  // A search can leave the chosen badge out, so the first one shown stands in.
  const picked = shown.some((r) => r.kind === chosen) ? chosen : shown[0]?.kind;
  // Folded from the server's own HTML, by a class, so a phone never jumps shorter after it opens. A search shows all.
  const [open, setOpen] = useState(false);
  const folded = !open && !searching && shown.length > PHONE_FIRST;
  /** The picked badge's line can sit under a phone's screen: it's brought into view, and a screen that shows it stays put. */
  const pick = (kind: string) => {
    setPicked(kind);
    requestAnimationFrame(() => document.getElementById(`badge-line-${kind}`)?.scrollIntoView({ block: "nearest" }));
  };
  const ground = theme === "dark" ? "bg-black" : "bg-white";
  return (
    <div className="mt-5">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 [&>*]:min-w-0">
        {shown.map((row, i) => {
          const v = variantFor(row);
          const on = row.kind === picked;
          return (
            <Fragment key={row.kind}>
              {" "}
              <li className={folded && i >= PHONE_FIRST ? "max-sm:hidden" : undefined}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(row.kind)}
                  className={`flex h-full min-h-11 w-full flex-col items-center justify-between gap-2 border-2 p-2 ${on ? "border-primary outline outline-2 outline-offset-2 outline-primary" : "border-border"} bg-card`}
                >
                  {/* Our own string from the renderer, which escapes its content; the badge's words stay out of the
                      button's name, which is its label (WCAG 2.5.3). */}
                  <span
                    aria-hidden="true"
                    className={`flex min-h-16 w-full flex-1 items-center justify-center p-2 [&_svg]:h-auto [&_svg]:max-w-full ${ground}`}
                    dangerouslySetInnerHTML={{ __html: `${v.svg} ` }}
                  />{" "}
                  <span className="text-sm font-bold leading-snug">{keepWhole(row.label)}</span>
                </button>{" "}
              </li>
            </Fragment>
          );
        })}
      </ul>{" "}
      {gone.length ? (
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          {keepWhole(`DOL no longer prints ${gone.join(" or ")}, so ${gone.length === 1 ? "that badge shows" : "those badges show"} no figure.`)}
        </p>
      ) : null}{" "}
      {folded ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={buttonVariants({ variant: "outline", className: "mt-3 w-full sm:hidden" })}
        >
          {`Show all ${shown.length}`}
        </button>
      ) : null}{" "}
      {shown.map((row) => {
        const v = variantFor(row);
        const code = snippet(row, v, format, origin);
        return (
          <div key={row.kind} id={`badge-line-${row.kind}`} hidden={row.kind !== picked} className="mt-4 border-2 border-border bg-tint p-4">
            <p className="font-heading text-lg font-bold">{keepWhole(row.label)}</p>{" "}
            <p className="mt-1 max-w-2xl text-base leading-relaxed text-soft">{keepWhole(row.meaning)}</p>{" "}
            {!row.styles.includes(style) ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Shown as {STYLE_LABELS[v.style].toLowerCase()}: {STYLE_LABELS[style].toLowerCase()} needs a figure this one
                doesn&apos;t have.
              </p>
            ) : null}{" "}
            {row.spec === null ? (
              <p className="mt-2 text-sm font-bold text-muted-foreground">
                Nothing was published for this one today, so the badge says so rather than showing an old number.
              </p>
            ) : null}{" "}
            <div className="mt-3 flex items-stretch gap-2 [&>*]:min-w-0">
              <pre
                role="region"
                aria-label={`${row.label} code`}
                tabIndex={0}
                className="flex-1 overflow-x-auto whitespace-nowrap border-2 border-border bg-card px-3 py-2.5 font-mono text-sm leading-relaxed"
              >
                <code>{code}</code>
              </pre>{" "}
              <CopyButton text={code} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function BadgeCatalogue({ rows, origin }: { rows: BadgeRow[]; origin: string }) {
  const [style, setStyle] = useState<BadgeStyle>("shield");
  const [theme, setTheme] = useState<BadgeTheme>("dark");
  const [format, setFormat] = useState<SnippetFormat>("markdown");

  const [query, setQuery] = useState("");

  const activeFormat = FORMATS.find((f) => f.id === format);
  const matches = useMemo(
    () => (query.trim() ? rows.filter((r) => hasEveryWord(query, [`${r.label} ${r.meaning} ${r.group}`])) : rows),
    [rows, query],
  );
  const groups = useMemo(() => {
    const seen: string[] = [];
    for (const r of matches) if (!seen.includes(r.group)) seen.push(r.group);
    const at = (g: string) => (GROUP_ORDER.indexOf(g) + 1 || GROUP_ORDER.length + 1);
    return seen.sort((a, b) => at(a) - at(b));
  }, [matches]);

  // The wall: the first two of each group, each figure's strip where it has one, dark, whatever the controls say.
  const wall = rows
    .filter((r, i) => !r.stopped && rows.slice(0, i).filter((x) => x.group === r.group && !x.stopped).length < 2)
    .map((r) => variantOf(r, r.styles.includes("shield") ? "shield" : r.styles[0]!, "dark"));
  const live = rows.filter((r) => r.spec).length;

  // Every shape any figure on the page supports, in a stable order.
  const styles = useMemo(() => {
    const order: BadgeStyle[] = ["shield", "card", "bar"];
    return order.filter((s) => rows.some((r) => r.styles.includes(s)));
  }, [rows]);

  /** The chosen shape if the figure has it, otherwise its own first. */
  const variantFor = useCallback(
    (row: BadgeRow): BadgeVariant => variantOf(row, row.styles.includes(style) ? style : row.styles[0]!, theme),
    [style, theme],
  );

  return (
    <>
      <section className="mt-10 bg-tint p-5 sm:p-6 border-2 shadow-hard border-border">
        <h2 className={SECTION_TITLE}>Find one and set it up</h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Search the badges, then pick a shape, a background and a snippet once for all of them.
        </p>

        <RecentSearchesField record="filter" value={query} onRestore={setQuery} className="mt-4 max-w-xl">
          <label className="flex min-h-11 w-full items-center gap-2 border-2 border-input bg-card px-3 focus-within:ring-2 focus-within:ring-primary">
            <MagnifyingGlassIcon size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />{" "}
            <span className="sr-only">Find a badge </span>{" "}
            <input
              maxLength={SEARCH_TEXT_MAX}
              type="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Try queue, I-140 or India"
              className="w-full min-w-0 bg-transparent text-base outline-none"
            />
          </label>
        </RecentSearchesField>{" "}
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {query.trim() ? `${matches.length} of ${rows.length} badges match.` : ""}
        </p>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3 [&>*]:min-w-0">
          <div>
            <p className="font-heading text-sm font-bold">Shape</p>{" "}
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Badge shape">
              {styles.map((s) => (
                <Chip key={s} active={style === s} onClick={() => setStyle(s)}>{STYLE_LABELS[s]}</Chip>
              ))}
            </div>{" "}
            <p className="mt-2 text-sm text-muted-foreground">{STYLE_HINTS[style]}</p>
          </div>

          <div>
            <p className="font-heading text-sm font-bold">Background</p>{" "}
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Badge background">
              {BADGE_THEMES.map((t) => (
                <Chip key={t} active={theme === t} onClick={() => setTheme(t)}>
                  {t === "dark" ? "Dark" : "Light"}
                </Chip>
              ))}
            </div>{" "}
            <p className="mt-2 text-sm text-muted-foreground">
              Pick the one that matches the page you&apos;re pasting into.
            </p>
          </div>

          <div>
            <p className="font-heading text-sm font-bold">Snippet</p>{" "}
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Snippet format">
              {FORMATS.map((f) => (
                <Chip key={f.id} active={format === f.id} onClick={() => setFormat(f.id)}>{keepWhole(f.label)}</Chip>
              ))}
            </div>{" "}
            {activeFormat ? <p className="mt-2 text-sm text-muted-foreground">Good for {activeFormat.hint}.</p> : null}
          </div>
        </div>
      </section>

      {/* Every badge, live, at the size it renders on somebody else's page. `bg-black`, not the site's inverted
          band: that token flips with the theme and becomes a near-white slab in dark mode. */}
      {query.trim() ? null : (
        <section className="mt-8 bg-black p-5 sm:p-8 border-2 shadow-hard border-border">
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-3">
            {wall.map((v) => (
              <li
                key={v.path}
                className="inline-flex"
                /* Our own string from the renderer, which escapes its content. The trailing space keeps one badge's
                   last word off the next one's first for a text extractor; it collapses in the flex row. */
                dangerouslySetInnerHTML={{ __html: `${v.svg} ` }}
              />
            ))}
          </ul>{" "}
          <p className="mt-6 tabular-nums text-sm leading-relaxed text-white/70">
            {live} of {rows.length} carrying a figure right now. The rest say so and never show an old number.
          </p>
        </section>
      )}

      {groups.map((group) => (
        <section key={group} className="mt-12">
          <h2 className={SECTION_TITLE}>{group}</h2>{" "}
          {GROUP_USE[group] ? <p className="mt-1 text-base leading-relaxed text-muted-foreground">{keepWhole(GROUP_USE[group])}</p> : null}{" "}
          {matrixOf(matches.filter((r) => r.group === group)) ? (
            <MatrixGroup
              rows={matches.filter((r) => r.group === group)}
              variantFor={variantFor}
              format={format}
              origin={origin}
              theme={theme}
            />
          ) : (
            <PickerGroup
              searching={query.trim() !== ""}
              rows={matches.filter((r) => r.group === group)}
              variantFor={variantFor}
              style={style}
              format={format}
              origin={origin}
              theme={theme}
            />
          )}
        </section>
      ))}
    </>
  );
}
