/** The small colour pictures: each file is there, light, used, and marked for the way its part answers the mouse. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BOLD_PICTURES } from "@/lib/boldPictures";
import { TOPICS } from "@/lib/content/topics";
import { BoldPicture } from "../bold-picture";
import { aimAngle, liftShare, nearestIndex, nearestOnLine, nearestTurn, parsePoints, REACH } from "../picture-motion";

const ROOT = process.cwd();
const entries = Object.entries(BOLD_PICTURES);
const file = (src: string) => readFileSync(path.join(ROOT, "public", src), "utf8");
const MARK: Record<string, RegExp> = {
  "show-near": /<g data-spot-item="">/,
  lift: /data-spot-lift="[-\d.]+ [-\d.]+"/,
  aim: /<g transform="matrix[^>]*>.*data-spot-aim="\d+"/,
  slide: /data-pivot="[-\d.]+ [-\d.]+".*data-spot-slide="[-\d.]+ [-\d.]+;[-\d.]+ [-\d.]+"/,
  follow: /data-spot-follow="[-\d.]+ [-\d.]+"/,
};

function sources(dir: string): string {
  return readdirSync(dir)
    .filter((n) => n !== "__tests__" && !/\.stories\./.test(n) && n !== "boldPictures.ts")
    .map((n) => path.join(dir, n))
    .map((p) => (statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(p) ? readFileSync(p, "utf8") : ""))
    .join("\n");
}

describe("the small colour pictures", () => {
  it.each(entries)("%s: one file at its declared size, light, its moving part marked", (_, p) => {
    const svg = file(p.src);
    expect(Buffer.byteLength(svg)).toBeLessThan(16 * 1024);
    expect(svg).toContain(`width="${p.width}" height="${p.height}"`);
    const act = /data-spot-act="([a-z-]+)"/.exec(svg)?.[1] ?? "";
    expect(svg).toMatch(MARK[act] ?? /a known act/);
    // the still picture shows exactly one of the places the pointer can choose
    if (act === "show-near") expect(svg.match(/data-spot-item="">/g)).toHaveLength(1);
  });

  it("keeps nothing in the folder the list doesn't name", () => {
    expect(readdirSync(path.join(ROOT, "public", "images", "bold")).sort()).toEqual(entries.map(([, p]) => path.basename(p.src)).sort());
  });

  it("draws each one flat too, under the same name and size", () => {
    const dir = path.join(ROOT, "public", "images", "flat");
    expect(readdirSync(dir).sort()).toEqual(entries.map(([name]) => `${name}.svg`).sort());
    for (const [name, p] of entries) {
      const svg = readFileSync(path.join(dir, `${name}.svg`), "utf8");
      expect(Buffer.byteLength(svg), name).toBeLessThan(6 * 1024);
      expect(svg, name).toContain(`width="${p.width}" height="${p.height}"`);
    }
  });

  // The typecheck can't see inside an article, and a name that isn't there stops the whole page from drawing.
  it("is on the list when an article's figure names it", () => {
    const articles = ["guides", "blog"].flatMap((d) => readdirSync(path.join(ROOT, "content", d)).filter((n) => n.endsWith(".mdx")).map((n) => path.join(d, n)));
    const named = articles.flatMap((a) => [...readFileSync(path.join(ROOT, "content", a), "utf8").matchAll(/\bpicture: "([^"]+)"/g)].map((m) => ({ a, name: m[1] ?? "" })));
    expect(named.length).toBeGreaterThan(20);
    expect(named.filter(({ name }) => !(name in BOLD_PICTURES))).toEqual([]);
  });

  it("is the 3D one unless it's asked for flat, which has nothing for the pointer to move", () => {
    const src = (flat: boolean) => render(<BoldPicture name="queue" flat={flat} />).container;
    expect(src(false).querySelector("[data-spot] img")).toHaveAttribute("src", "/images/bold/queue.svg");
    expect(src(true).querySelector("img")).toHaveAttribute("src", "/images/flat/queue.svg");
    expect(src(true).querySelector("[data-spot]")).toBeNull();
  });

  it("uses every picture somewhere, and gives every topic one", () => {
    const all = sources(path.join(ROOT, "src"));
    for (const [name] of entries) expect(all.includes(`"${name}"`), name).toBe(true);
    for (const list of Object.values(TOPICS)) for (const t of list) expect(BOLD_PICTURES, t.id).toHaveProperty(t.picture);
  });

  it("is hidden from screen readers and loads late", () => {
    const { container } = render(<BoldPicture name="queue" framed className="w-24" />);
    const wrap = container.firstElementChild as HTMLElement;
    expect(wrap).toHaveAttribute("aria-hidden", "true");
    expect(wrap).toHaveClass("w-24", "border-2");
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("loading", "lazy");
  });
});

describe("what the pointer moves", () => {
  it("picks the place nearest the pointer", () => {
    expect(nearestIndex([[0, 0], [10, 0], [20, 0]], [12, 3])).toBe(1);
  });
  it("points a hand at the pointer, turning the short way round", () => {
    expect(aimAngle([0, -10])).toBeCloseTo(0);
    expect(aimAngle([10, 0])).toBeCloseTo(90);
    expect(aimAngle([0, 10])).toBeCloseTo(180);
    expect(nearestTurn(225, -130)).toBe(230);
    expect(nearestTurn(359, 1)).toBe(361);
  });
  it("slides no farther than the ends of its line", () => {
    expect(nearestOnLine([0, 0], [10, 0], [4, 7])).toEqual([4, 0]);
    expect(nearestOnLine([0, 0], [10, 0], [40, 7])).toEqual([10, 0]);
    expect(nearestOnLine([0, 0], [10, 0], [-3, 1])).toEqual([0, 0]);
  });
  it("lifts fully on the picture and lets go past its reach", () => {
    expect([liftShare(0), liftShare(REACH), liftShare(REACH * 2)]).toEqual([1, 0, 0]);
  });
  it("reads the drawing's numbers and drops anything else", () => {
    expect(parsePoints("1 2;3.5 -4")).toEqual([[1, 2], [3.5, -4]]);
    expect(parsePoints("1;x y")).toEqual([]);
  });
});
