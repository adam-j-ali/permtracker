import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { homeSample, likelySpan } from "@/lib/homeSample";

import { webpSize } from "../../../../test-utils/image-size";

vi.mock("next/image", () => ({
  default: (p: { src: string; alt: string; width: number; height: number; loading?: "lazy" | "eager" }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.src} alt={p.alt} width={p.width} height={p.height} loading={p.loading} />
  ),
}));

const { HeroSection } = await import("../HeroSection");
const { heroFigures } = await import("../HeroSection");
const { MonthBoard } = await import("@/components/queue/MonthBoard");
const { ExplainerFilm } = await import("../ExplainerFilm");
const { FILM_ATTORNEYS, FILM_WAITING } = await import("@/lib/constants/films");

const PUBLIC = join(process.cwd(), "public");

function textOf(html: string): string {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el.textContent ?? "";
}

describe("the answer and the figures at the top of the homepage", () => {
  const board = { frontierMonth: "2025-12-01", lastDay: { date: "2026-10-05", total: 552 }, pending: 91933, checkedAt: null };
  const months = [
    { month: "2025-11", decided: 900, waiting: 100, total: 1000, isFront: false, isPartial: false },
    { month: "2025-12", decided: 300, waiting: 700, total: 1000, isFront: true, isPartial: false },
    { month: "2026-01", decided: 0, waiting: 0, total: 0, isFront: false, isPartial: true },
  ];
  const html = renderToStaticMarkup(<HeroSection board={board} months={months} />);

  it("answers with DOL's month in the H1, and says each figure once", () => {
    const h1 = html.slice(html.indexOf("<h1"), html.indexOf("</h1>"));
    expect(textOf(h1)).toMatch(/DOL is deciding PERM cases filed in\s*December 2025/);
    const text = textOf(html);
    expect(text.match(/91,933/g)).toHaveLength(1);
    expect(text.match(/552/g)).toHaveLength(1);
  });

  it("drops a figure whose value is missing, and never invents one", () => {
    expect(heroFigures(undefined, null)).toEqual([]);
    const rows = heroFigures({ frontierMonth: null, lastDay: null, pending: 91933, checkedAt: null, pwdPending: null }, null);
    expect(rows).toEqual([{ label: "PERM cases still waiting", value: "91,933" }]);
  });

  it("the wait is the live reading, dated, never the quarterly file's month (Oct 28 2026)", () => {
    // The hero said "A PERM case takes 13 months" from DOL's June file while DOL was deciding January's
    // cases in October (about 9 months). The figure is /today's: what DOL's last working day's cases waited.
    const html = renderToStaticMarkup(<HeroSection board={board} months={months} wait={{ days: 289, on: "2026-10-27" }} />);
    expect(textOf(html)).toContain("People who heard Oct 27 waited");
    expect(textOf(html)).toContain("9½ months");
    expect(textOf(html)).not.toContain("13 months");
    expect(heroFigures(board, { days: 0, on: "2026-10-27" }).some((r) => r.label.endsWith("waited"))).toBe(false);
  });

  it("names the day by its date, never a weekday that reads as a month", () => {
    const rows = heroFigures(
      { frontierMonth: "2025-12-01", lastDay: { date: "2026-09-30", total: 901 }, pending: 91933, checkedAt: null, pwdPending: 47941 },
      { days: 289, on: "2026-09-30" },
    );
    expect(rows.map((r) => `${r.label}=${r.value}`)).toEqual([
      "People who heard Sep 30 waited=9½ months",
      "PERM cases still waiting=91,933",
      "Decided on Sep 30=901",
      "Wage requests waiting=47,941",
    ]);
  });

  it("draws one button a month, marks DOL's month, and links only months with cases", () => {
    const board = renderToStaticMarkup(<MonthBoard months={months} earlierHref="/perm-queue#earlier-months" />);
    expect([...board.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "/perm-queue/2025-11",
      "/perm-queue/2025-12",
      "/perm-queue#earlier-months",
    ]);
    // The flag sits in the month it names, once, and each button says its count in words.
    expect(board.split("DOL is here")).toHaveLength(2);
    const front = board.slice(board.indexOf('href="/perm-queue/2025-12"'), board.indexOf("Before November 2025"));
    expect(front).toContain("DOL is here");
    expect(textOf(front)).toContain("decided: 300 of 1,000 cases filed in December 2025");
    expect(renderToStaticMarkup(<MonthBoard months={[]} />)).toBe("");
  });

  it("puts the case box right after the answer, then the figures, the pictures, the steps after PERM and the months", () => {
    const order = ["</h1>", "Where&#x27;s my case?", "PERM cases still waiting", "How long a case takes", "Past PERM already?", "When did you file?", "Still waiting"].map((needle) =>
      html.indexOf(needle),
    );
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // One copy of each part: a second, hidden copy reaches a search engine as repeated or glued words.
    for (const once of ["Where&#x27;s my case?", "Past PERM already?", "PERM cases still waiting", "When did you file?"]) expect(html.split(once)).toHaveLength(2);
  });

  it("offers the three steps after PERM as links, each name written once", () => {
    const nav = html.match(/<nav aria-label="The steps after PERM"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    expect([...nav.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1])).toEqual(["/uscis-processing-times/i-140", "/visa-bulletin", "/uscis-processing-times/i-485"]);
    expect(textOf(nav)).toBe("Past PERM already? I-140 times Visa bulletin I-485 times ");
  });

  it("opens the waiting wage requests from their count and the day's own page from the day's count, and links no other figure", () => {
    const withWage = renderToStaticMarkup(<HeroSection board={{ ...board, pwdPending: 46298 }} months={months} />);
    // A count of requests waiting opens the requests waiting; the calculator stays one tap on from there.
    expect(withWage).toMatch(/<a [^>]*href="\/pwd-cases"[^>]*>46,298<\/a>/);
    const linked = heroFigures({ ...board, pwdPending: 46298 }, null).filter((f) => f.href);
    expect(linked.map((f) => f.label)).toEqual(["Decided on Oct 5", "Wage requests waiting"]);
    // The count of a day opens that day: which cases, and the filing dates DOL reached.
    expect(linked[0]!.href).toBe(`/perm-updates/${board.lastDay!.date}`);
  });

  it("draws the box's answer from a real filing month, and says it in words when the estimate can't be made", () => {
    const sample = { filed: "2026-03-15", casesAhead: 27106, likely: likelySpan("2027-02-02", "2027-02-16"), stage: "soon" as const };
    const drawn = textOf(renderToStaticMarkup(<HeroSection board={board} months={months} sample={sample} />));
    expect(drawn).toContain("If you filed in mid-March 2026, you'd see");
    expect(drawn).toContain("27,106");
    expect(drawn).toContain("Feb 2 to 16, 2027");
    expect(drawn).toContain("Expected soon");
    expect(textOf(html)).toContain("When it'll likely be decided");
    expect(likelySpan("2026-12-20", "2027-01-08")).toBe("Dec 20, 2026 to Jan 8, 2027");
    expect(likelySpan("2027-01-20", "2027-03-08")).toBe("Jan 20 to Mar 8, 2027");
    // No estimate, no line to stand in, or a filing day still ahead: nothing is made up.
    expect(homeSample({ backlog: null } as never, null, "2026-12-24")).toBeNull();
    expect(homeSample({ backlog: null } as never, "2026-11", "2026-12-24")).toBeNull();
  });

  it("draws no chart without months, and keeps the case box", () => {
    const bare = renderToStaticMarkup(<HeroSection board={board} />);
    expect(bare).not.toContain("When did you file?");
    expect(bare).toContain("Where&#x27;s my case?");
  });
});


describe("ExplainerFilm", () => {
  it.each([FILM_WAITING, FILM_ATTORNEYS])("never downloads the film until asked: $title", (film) => {
    const html = renderToStaticMarkup(<ExplainerFilm film={film} />);
    // Until someone presses play there's no player at all, only the thumbnail.
    expect(html).not.toMatch(/<video|<source/);
    // Below the fold, so the thumbnail loads lazily rather than being preloaded.
    expect(html).not.toContain('rel="preload"');
    expect(html).toContain(film.poster);
    expect(html).toMatch(new RegExp(`aria-label="Play the film: ${film.title}, \\d:\\d{2}"`));
    // ...and search engines are still told the film exists, with its thumbnail.
    expect(html).toContain('"@type":"VideoObject"');
    expect(webpSize(join(PUBLIC, film.poster))).toEqual({ w: 1280, h: 720 });
    // Both cuts are there: the wide one, and the upright one a phone plays.
    for (const src of [film.src, film.phoneSrc]) expect(readFileSync(join(PUBLIC, src)).length).toBeGreaterThan(1_000_000);
    expect(film.transcript.length).toBeGreaterThan(5);
  });
});
