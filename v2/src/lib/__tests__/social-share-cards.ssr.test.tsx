/**
 * The cards drawn per page: an article's (its own header, the title on a band) and an entity's (a drawn case
 * folder and the name). In the node project, so Satori and sharp run as they do on the server.
 *
 * What this holds:
 *   - an entity card carries no figure, by its words and by its signature (a count can't be passed in);
 *   - an article card leads with the article's own header, and every article's header is on disk and decodes;
 *   - a screenshot of one of our pages never reaches a card (it carries the figures of its day), and that rule
 *     matches scripts/article-heroes.json, where the captures are listed;
 *   - an article without a header, or with one that can't be read, still gets a card;
 *   - a shared USCIS receipt month's card names its form and month and holds no other figure, not even the day, while
 *     its dated picture (not a card) carries every figure and the day, and neither carries a receipt number;
 *   - every card is a 1200x630 JPEG under the size WhatsApp drops silently.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ReactNode } from "react";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import { figureRuns, isBareFigure } from "../../../scripts/lib_card_mask.mjs";
import { balancedWidth, cardText, loadCardFonts } from "@/lib/cardKit";
import GLYPHS from "@/lib/cardGlyphs.json";
import { getPostBySlug, getPostSlugs } from "@/lib/content";
import {
  articleCardElement,
  cardCredit,
  cardPictureKind,
  generateArticleOG,
  loadCardPicture,
} from "@/lib/content/og-image";
import { isWholeHero } from "@/lib/content/wholeHeroes";
import type { ContentType } from "@/lib/content/types";
import { cardPictureElement, cardPrint, ENTITY_CARD, generateEntityOG } from "@/lib/entityOg";
import { ENTITY_KINDS, type EntityKind } from "@/lib/entityPayload";
import { SOCIAL_CARD_MAX_BYTES } from "@/lib/socialCard";
import { buildFormMonthShare, formMonthCard, formMonthTitle } from "@/lib/uscisMonthShare";
import { formMonthCardElement, formMonthPictureElement, generateFormMonthCard, renderFormMonthPicture } from "@/lib/uscisMonthShareImage";
import { formCardElement, generateFormCard } from "@/lib/uscisFormCard";
import { FORM_PAGES, formPage } from "@/lib/uscisForms";
import type { MonthProgress } from "@/lib/uscisSample";

const ROOT = process.cwd();
const RENDER_MS = 60_000;

/** Every string a card element draws, its function parts called the way Satori calls them. */
function textsOf(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(textsOf);
  if (!isValidElement(node)) return [];
  const { type, props } = node as { type: unknown; props: { children?: ReactNode } };
  if (typeof type === "function") return textsOf((type as (p: unknown) => ReactNode)(props));
  return textsOf(props.children);
}

/** The img sources an element draws. */
function imgsOf(node: ReactNode): string[] {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(imgsOf);
  if (!isValidElement(node)) return [];
  const { type, props } = node as { type: unknown; props: { children?: ReactNode; src?: string } };
  if (typeof type === "function") return imgsOf((type as (p: unknown) => ReactNode)(props));
  return [...(type === "img" && props.src ? [props.src] : []), ...imgsOf(props.children)];
}

/** Every figure a card's words hold: a figure inside a run of text, or a text that is only a number. */
function figuresIn(texts: string[]): string[] {
  return [...figureRuns(texts.join(" ")), ...texts.filter((t) => isBareFigure(t))];
}

/**
 * Stricter, for an entity card, whose own words (its kind, the wordmark, the address) hold no digit at all: any
 * digit outside the name is a figure that got in. The page cards' mask lets a one- or two-digit number pass as
 * fixed wording ("60 days' notice"); "12 PERM filings" would pass that, and fails this.
 */
function digitsIn(texts: string[]): string[] {
  return texts.filter((t) => /\d/.test(t));
}

async function expectCard(res: Response) {
  const bytes = Buffer.from(await res.arrayBuffer());
  expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  expect(bytes.byteLength).toBeLessThan(SOCIAL_CARD_MAX_BYTES);
  const meta = await sharp(bytes).metadata();
  expect(meta.format).toBe("jpeg");
  expect([meta.width, meta.height]).toEqual([1200, 630]);
  expect(meta.hasAlpha).toBe(false);
}

/** A picture's 16x12 grey thumbnail, to tell one photograph from another. */
async function thumb(input: Buffer): Promise<Buffer> {
  return sharp(input).resize(16, 12, { fit: "fill" }).greyscale().raw().toBuffer();
}
const distance = (a: Buffer, b: Buffer) => a.reduce((n, v, i) => n + Math.abs(v - (b[i] ?? 0)), 0) / a.length;

const TYPES: ContentType[] = ["blog", "guides", "changelog"];
const published = TYPES.flatMap((type) =>
  getPostSlugs(type)
    .map((slug) => ({ type, slug, post: getPostBySlug(type, slug)! }))
    .filter((p) => p.post.meta.published),
);

/** Every word an entity card holds: what's printed on it, then its picture's own. */
const entityTexts = (kind: EntityKind, name: string) => [
  ...cardPrint(ENTITY_CARD[kind].label, name).map((t) => t.text),
  ...textsOf(cardPictureElement(ENTITY_CARD[kind].Icon)),
];

describe("an entity card", () => {
  it("names the kind and the name, and holds no figure", () => {
    for (const kind of ENTITY_KINDS) {
      const texts = entityTexts(kind, "Acme Widgets LLC");
      expect(texts.join(" ")).toContain("Acme Widgets LLC");
      expect(texts[0]).toMatch(/^(Employer|Law firm|Occupation)$/);
      expect(digitsIn(texts), kind).toEqual([]);
      expect(figuresIn(texts), kind).toEqual([]);
    }
  });

  it("is checked by a test that would see a count (a control: the old card's sentence fails it)", () => {
    expect(digitsIn(["Employer", "Acme", "1,234 PERM filings in the Department of Labor's disclosure files."])).toHaveLength(1);
    expect(digitsIn(["Employer", "Acme", "12 PERM filings"])).toEqual(["12 PERM filings"]);
    expect(digitsIn(["Employer", "Acme", "12"])).toEqual(["12"]);
  });

  it("takes a kind and a name and nothing else, so no count can be passed in", () => {
    expect(generateEntityOG.length).toBe(2);
  });

  it("keeps a long legal name whole to a word, and draws only what its faces can", () => {
    const texts = entityTexts("employer", "The Board of Trustees of the Northwind Junior College District, a body having corporate powers");
    const name = texts.slice(1, texts.findIndex((t) => t.endsWith("...")) + 1).join(" ");
    expect(name).toBe("The Board of Trustees of the Northwind Junior College District, a body having...");
    expect(entityTexts("attorney", "Société Lumière – Avocats").join(" ")).toContain("Societe Lumiere - Avocats");
  });

  it(
    "renders as a 1200x630 JPEG under the size cap, for every kind",
    async () => {
      for (const kind of ENTITY_KINDS) await expectCard(await generateEntityOG(kind, "Acme Widgets LLC"));
    },
    RENDER_MS,
  );
});

describe("an article card", () => {
  it("finds the articles (a control: an empty list would pass everything below)", () => {
    expect(published.length).toBeGreaterThan(150);
  });

  it(
    "leads with the article's own photograph, not another's",
    async () => {
      const own = getPostBySlug("guides", "ultimate-perm-guide-2026")!;
      const other = getPostBySlug("blog", "eb2-vs-eb3-by-the-numbers")!;
      const picture = (await loadCardPicture(own.meta))!;
      expect(picture.kind).toBe("photo");
      expect(imgsOf(articleCardElement(own.meta, picture))).toEqual([picture.src]);

      const drawn = await thumb(Buffer.from(picture.src.split(",")[1]!, "base64"));
      const header = await thumb(readFileSync(join(ROOT, "public", own.meta.image!)));
      const otherHeader = await thumb(readFileSync(join(ROOT, "public", other.meta.image!)));
      expect(distance(drawn, header)).toBeLessThan(6);
      expect(distance(drawn, otherHeader)).toBeGreaterThan(20);
    },
    RENDER_MS,
  );

  it("has every published article's header on disk, at the header's size", async () => {
    const missing: string[] = [];
    for (const { type, slug, post } of published) {
      if (!post.meta.image) continue;
      const file = join(ROOT, "public", post.meta.image);
      if (!existsSync(file)) {
        missing.push(`${type}/${slug}: no ${post.meta.image}`);
        continue;
      }
      const meta = await sharp(file).metadata();
      if (meta.width !== 1600 || meta.height !== 1200) missing.push(`${type}/${slug}: ${meta.width}x${meta.height}`);
    }
    expect(missing).toEqual([]);
  });

  it("never shows a screenshot of our own page, and the captures listed in article-heroes.json are the ones it skips", () => {
    const heroes = JSON.parse(readFileSync(join(ROOT, "scripts", "article-heroes.json"), "utf8")) as Record<string, Record<string, unknown>>;
    const wrong: string[] = [];
    for (const { type, slug, post } of published) {
      const spec = heroes[`${type}/${slug}`];
      if (!spec || !post.meta.image) continue;
      const kind = cardPictureKind(post.meta);
      const expected = "capture" in spec ? "page" : "drawing" in spec || isWholeHero(post.meta.image) ? "whole" : "photo";
      if (kind !== expected) wrong.push(`${type}/${slug}: ${kind}, expected ${expected}`);
    }
    expect(wrong).toEqual([]);
  });

  it("draws no img for a page capture, so its figures can't reach the card", async () => {
    const post = published.find((p) => cardPictureKind(p.post.meta) === "page")!.post;
    const picture = (await loadCardPicture(post.meta))!;
    expect(picture.kind).toBe("page");
    expect(imgsOf(articleCardElement(post.meta, picture))).toEqual([]);
    expect(figuresIn(textsOf(articleCardElement({ title: "A title", imageCredit: post.meta.imageCredit }, picture)))).toEqual([]);
  });

  it("credits a photo where its licence asks, says when a screen is a sample, and adds nothing else", () => {
    expect(cardCredit("Photo: G. Edward Johnson / Wikimedia Commons, CC BY 4.0", "photo")).toBe(
      "Photo: G. Edward Johnson / Wikimedia Commons, CC BY 4.0, cropped",
    );
    // ShareAlike: the card is a cropped copy with a title band, an adaptation, so it's offered under the same licence.
    expect(cardCredit("Photo: Tdorante10 / Wikimedia Commons, CC BY-SA 4.0", "photo")).toMatch(
      /CC BY-SA 4\.0, cropped; this card under the same licence$/,
    );
    expect(cardCredit("Photo: A. Person / Wikimedia Commons, CC BY 4.0", "photo")).not.toMatch(/same licence/);
    expect(cardCredit("Photo: U.S. Department of State, Evan Eile / Wikimedia Commons, public domain", "photo")).toBeNull();
    expect(cardCredit("Photo: Pixel.la / Wikimedia Commons, CC0", "photo")).toBeNull();
    expect(cardCredit("The PERM Tracker app, drawn from a sample firm's cases", "whole")).toBe("The PERM Tracker app, drawn from a sample firm's cases");
    expect(cardCredit("Screenshot of permtracker.app, November 11, 2026", "page")).toBeNull();
  });

  it(
    "renders each kind as a 1200x630 JPEG under the size cap",
    async () => {
      for (const kind of ["photo", "whole", "page"] as const) {
        const p = published.find((x) => x.post.meta.image && cardPictureKind(x.post.meta) === kind)!;
        await expectCard(await generateArticleOG(p.post.meta, p.type));
      }
    },
    RENDER_MS,
  );

  it(
    "still renders without a header, or with one that can't be read, as the title card",
    async () => {
      const post = getPostBySlug("guides", "ultimate-perm-guide-2026")!;
      await expectCard(await generateArticleOG({ ...post.meta, image: undefined }, "guides"));
      // A header that can't be read says so in the log, and the card falls back rather than failing the build.
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const gone = { ...post.meta, image: "/images/content/heroes/guides/no-such-header.webp" };
      expect(await loadCardPicture(gone)).toBeNull();
      await expectCard(await generateArticleOG(gone, "guides"));
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("no-such-header.webp is unreadable"), expect.anything());
      warn.mockRestore();
    },
    RENDER_MS,
  );
});

describe("a USCIS form's page", () => {
  it("has a card that names the form and holds no figure, for every form", () => {
    for (const page of FORM_PAGES) {
      const words = textsOf(formCardElement(page, [0.4, null, 1])).join(" ");
      expect(words).toContain(`${page.form} processing time`);
      expect(digitsIn([words.replace(page.form, "").replace(page.name, "").replace(page.lines[0]?.label ?? "", "")]), page.form).toEqual([]);
    }
  });

  it("renders without quarterly rows, words alone", async () => {
    await expectCard(await generateFormCard(formPage("i-212")!, []));
  }, RENDER_MS);
});

describe("a shared USCIS receipt month", () => {
  // April 2026's I-765s as the sample held them on Nov 30 2026, every number checked.
  const APRIL: MonthProgress = {
    month: "2026-04",
    counted: 85754,
    approved: 39824 / 85754,
    closed: 9189 / 85754,
    withdrawn: 30 / 85754,
    open: 36711 / 85754,
    approvedLow: 39824 / 85754,
    approvedHigh: 39824 / 85754,
    full: true,
    counts: { approved: 39824, closed: 9189, withdrawn: 30, open: 36711 },
  };
  const share = buildFormMonthShare({ form: "I-765", slug: "i-765", row: APRIL, asOf: "2026-11-30" });
  const title = formMonthTitle("I-765", "2026-04");
  /** A card's words with its title taken out: the title is what the card is of, as an entity card's name is. */
  const outsideTitle = (texts: string[]) => {
    const all = texts.join(" ");
    expect(all).toContain(title);
    return all.replace(title, "");
  };

  it("draws a card that names the form and the month, and holds no other figure, not even the day", () => {
    const rest = outsideTitle(textsOf(formMonthCardElement(formMonthCard(share))));
    expect(digitsIn([rest])).toEqual([]);
    expect(figuresIn([rest])).toEqual([]);
    expect(rest).toContain("Still open");
  });

  it("is checked by a test that would see a figure (a control: the dated picture's words fail it)", () => {
    const rest = outsideTitle(textsOf(formMonthPictureElement(share)));
    expect(figuresIn([rest])).toEqual(expect.arrayContaining(["46%", "39,824", "85,754", "November 30, 2026"]));
    expect(digitsIn([rest]).length).toBeGreaterThan(0);
  });

  it("takes the form, the month and the bar's shares and nothing else, so no figure can be passed in as words", () => {
    expect(Object.keys(formMonthCard(share)).sort()).toEqual(["form", "fractions", "month"]);
  });

  it("carries no receipt number or block code, on the card or the picture", () => {
    for (const el of [formMonthCardElement(formMonthCard(share)), formMonthPictureElement(share)]) {
      const words = textsOf(el).join(" ");
      expect(words).not.toMatch(/\b[A-Z]{3}\d{10}\b/);
      expect(words).not.toMatch(/\b(?:IOE|EAC|WAC|LIN|SRC|NBC|MSC|YSC)\d{5,}\b/);
    }
  });

  it("dates the picture and names its page, so it says where and when it's from when pasted alone", () => {
    const words = textsOf(formMonthPictureElement(share)).join(" ");
    expect(words).toContain("as of November 30, 2026");
    expect(words).toContain("permtracker.app/uscis-processing-times/i-765/2026-04");
  });

  it(
    "renders the card as a 1200x630 JPEG under the size cap, and the picture as a 1200x630 PNG a clipboard takes",
    async () => {
      await expectCard(await generateFormMonthCard(formMonthCard(share)));
      const png = Buffer.from(await renderFormMonthPicture(share, await loadCardFonts()).arrayBuffer());
      const meta = await sharp(png).metadata();
      expect(meta.format).toBe("png");
      expect([meta.width, meta.height]).toEqual([1200, 630]);
      expect(png.byteLength).toBeLessThan(SOCIAL_CARD_MAX_BYTES);
    },
    RENDER_MS,
  );
});

describe("the card kit", () => {
  it("folds text to what the faces can draw", () => {
    expect(cardText("Société’s “H‑1B” — fees…")).toBe(`Societe's "H-1B" - fees...`);
  });

  it("balances a two-line title and leaves a one-line title its full width", () => {
    const width = balancedWidth("Which companies sponsor the most green cards?", 52, 1088);
    expect(width).toBeLessThan(800);
    expect(width).toBeGreaterThan(500);
    expect(balancedWidth("Corrections", 60, 1088)).toBe(1088);
  });

  it("measures the heading with the font's own advance widths", () => {
    // The table directory, hhea's metric count, hmtx, and cmap's format 4 subtable: enough of a TTF to read the
    // advance width of each printable ASCII character.
    const ttf = readFileSync(join(ROOT, "public", "fonts", "space-grotesk-700.ttf"));
    const tables = new Map<string, number>();
    for (let i = 0; i < ttf.readUInt16BE(4); i++) {
      const at = 12 + i * 16;
      tables.set(ttf.toString("latin1", at, at + 4), ttf.readUInt32BE(at + 8));
    }
    const metrics = ttf.readUInt16BE(tables.get("hhea")! + 34);
    const hmtx = tables.get("hmtx")!;
    const cmap = tables.get("cmap")!;
    let sub = -1;
    for (let i = 0; i < ttf.readUInt16BE(cmap + 2); i++) {
      const at = cmap + 4 + i * 8;
      const off = cmap + ttf.readUInt32BE(at + 4);
      if (ttf.readUInt16BE(off) === 4) sub = off;
    }
    expect(sub).toBeGreaterThan(0);
    const segs = ttf.readUInt16BE(sub + 6) / 2;
    const ends = sub + 14;
    const starts = ends + segs * 2 + 2;
    const deltas = starts + segs * 2;
    const ranges = deltas + segs * 2;
    const glyph = (code: number): number => {
      for (let s = 0; s < segs; s++) {
        if (code > ttf.readUInt16BE(ends + s * 2)) continue;
        const start = ttf.readUInt16BE(starts + s * 2);
        if (code < start) return 0;
        const delta = ttf.readInt16BE(deltas + s * 2);
        const range = ttf.readUInt16BE(ranges + s * 2);
        if (range === 0) return (code + delta) & 0xffff;
        const g = ttf.readUInt16BE(ranges + s * 2 + range + (code - start) * 2);
        return g === 0 ? 0 : (g + delta) & 0xffff;
      }
      return 0;
    };
    const advance = (g: number) => ttf.readUInt16BE(hmtx + Math.min(g, metrics - 1) * 4);
    const fromFont = Array.from({ length: 95 }, (_, i) => advance(glyph(32 + i)));
    expect(fromFont).toEqual(GLYPHS.heading.advance);
  });
});

describe("the card routes", () => {
  const app = join(ROOT, "src", "app", "(site)", "(public)");
  const routes = readdirSync(app, { recursive: true })
    .map(String)
    .filter((f) =>
      /((blog|guides|changelog|perm-employers|perm-attorneys|perm-wages)\/\[slug\]|uscis-processing-times\/\[form\](\/\[month\])?)\/opengraph-image\.tsx$/.test(f),
    );

  it("finds all eight (a control)", () => {
    expect(routes.length).toBe(8);
  });

  it.each(routes)("%s says it serves a JPEG", (route) => {
    const src = readFileSync(join(app, route), "utf8");
    expect(src).toContain("export const contentType = SOCIAL_CARD_CONTENT_TYPE;");
    expect(src).not.toMatch(/image\/png/);
  });
});
