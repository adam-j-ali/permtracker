/**
 * What permtracker.app asks the popup to show, as a list of blocks the popup draws. The site sends them beside an
 * answer (`view` in the JSON), so what a card says, its pictures and its order change on the site any day, with no new
 * version of the extension. The extension keeps the rules that make that safe:
 *
 * - every value is set as text, never as markup;
 * - a link goes to permtracker.app or the person's own USCIS account, nowhere else, and opens in a new tab;
 * - a picture loads from permtracker.app only, and needs its words for a screen reader;
 * - a block type this version doesn't know is skipped, so a newer site never breaks an older extension;
 * - lengths and counts are capped, so a bad answer can't flood the popup.
 *
 * Pure parsing (`parseBlocks`) is apart from drawing (`blocksEl`), so both are tested without Chrome.
 */
import { API_ORIGIN } from "./api";
import { el } from "./view";

export const BLOCKS_VERSION = 1;
export const MAX_BLOCKS = 60;
export const MAX_ITEMS = 60;
export const MAX_TEXT = 600;

/** The status colours, the site's own: done or approved, waiting, refused, withdrawn, information, plain. */
export const TINTS = ["good", "wait", "bad", "withdrawn", "aside", "flat"] as const;
export type Tint = (typeof TINTS)[number];

export interface BlockLink {
  text: string;
  href: string;
}

export type Block =
  | { t: "kicker"; text: string }
  | { t: "heading"; text: string; level: 2 | 3 }
  | { t: "text"; text: string; muted: boolean }
  | { t: "pill"; text: string; tint: Tint }
  | { t: "notice"; text: string; tint: Tint }
  | { t: "rows"; rows: { label: string; value: string; note: string | null }[] }
  | { t: "stat"; value: string; label: string; tint: Tint | null }
  | { t: "bar"; label: string; share: number; text: string | null; tint: Tint }
  | { t: "timeline"; items: { when: string; text: string; code: string | null; tint: Tint | null; now: boolean }[] }
  | { t: "steps"; items: { text: string; state: "done" | "now" | "ahead" | "stopped"; note: string | null }[] }
  | { t: "image"; src: string; alt: string; width: number | null; height: number | null }
  | { t: "next"; title: string; body: string; link: BlockLink | null }
  | { t: "links"; links: BlockLink[] }
  | { t: "celebrate"; title: string; text: string | null }
  | { t: "asof"; text: string }
  | { t: "divider" };

const USCIS_ACCOUNT = "https://my.uscis.gov/";
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim().length > 0 ? v.slice(0, MAX_TEXT) : null);
const textOrNull = (v: unknown): string | null => (v === undefined || v === null ? null : text(v));
const tint = (v: unknown): Tint | null => (typeof v === "string" && (TINTS as readonly string[]).includes(v) ? (v as Tint) : null);

/** A link the popup may draw from a block: permtracker.app, or the person's own USCIS account. */
export function safeHref(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 2_000) return null;
  return v.startsWith(`${API_ORIGIN}/`) || v.startsWith(USCIS_ACCOUNT) ? v : null;
}

/** A picture the popup may load: permtracker.app only. */
export function safeSrc(v: unknown): string | null {
  return typeof v === "string" && v.length <= 2_000 && v.startsWith(`${API_ORIGIN}/`) ? v : null;
}

function link(v: unknown): BlockLink | null {
  if (!isObj(v)) return null;
  const t = text(v.text);
  const href = safeHref(v.href);
  return t && href ? { text: t, href } : null;
}

const dim = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 2_000 ? Math.round(v) : null);

/** One block, or null when it's malformed or of a type this version doesn't draw. */
export function parseBlock(v: unknown): Block | null {
  if (!isObj(v) || typeof v.t !== "string") return null;
  switch (v.t) {
    case "kicker":
    case "asof": {
      const t = text(v.text);
      return t ? { t: v.t, text: t } : null;
    }
    case "heading": {
      const t = text(v.text);
      return t ? { t: "heading", text: t, level: v.level === 3 ? 3 : 2 } : null;
    }
    case "text": {
      const t = text(v.text);
      return t ? { t: "text", text: t, muted: v.muted === true } : null;
    }
    case "pill":
    case "notice": {
      const t = text(v.text);
      return t ? { t: v.t, text: t, tint: tint(v.tint) ?? (v.t === "pill" ? "flat" : "aside") } : null;
    }
    case "rows": {
      if (!Array.isArray(v.rows)) return null;
      const rows = v.rows.slice(0, MAX_ITEMS).flatMap((r) => {
        if (!isObj(r)) return [];
        const label = text(r.label);
        const value = text(r.value);
        return label && value ? [{ label, value, note: textOrNull(r.note) }] : [];
      });
      return rows.length ? { t: "rows", rows } : null;
    }
    case "stat": {
      const value = text(v.value);
      const label = text(v.label);
      return value && label ? { t: "stat", value: value.slice(0, 40), label, tint: tint(v.tint) } : null;
    }
    case "bar": {
      const label = text(v.label);
      const share = typeof v.share === "number" && Number.isFinite(v.share) ? Math.min(1, Math.max(0, v.share)) : null;
      return label && share !== null ? { t: "bar", label, share, text: textOrNull(v.text), tint: tint(v.tint) ?? "good" } : null;
    }
    case "timeline": {
      if (!Array.isArray(v.items)) return null;
      const items = v.items.slice(0, MAX_ITEMS).flatMap((i) => {
        if (!isObj(i)) return [];
        const when = text(i.when);
        const t = text(i.text);
        const code = typeof i.code === "string" && /^[A-Z0-9]{1,8}$/.test(i.code) ? i.code : null;
        return when && t ? [{ when: when.slice(0, 60), text: t, code, tint: tint(i.tint), now: i.now === true }] : [];
      });
      return items.length ? { t: "timeline", items } : null;
    }
    case "steps": {
      if (!Array.isArray(v.items)) return null;
      const states = ["done", "now", "ahead", "stopped"] as const;
      const items = v.items.slice(0, MAX_ITEMS).flatMap((i) => {
        if (!isObj(i)) return [];
        const t = text(i.text);
        const state = (states as readonly unknown[]).includes(i.state) ? (i.state as (typeof states)[number]) : null;
        return t && state ? [{ text: t, state, note: textOrNull(i.note) }] : [];
      });
      return items.length ? { t: "steps", items } : null;
    }
    case "image": {
      const src = safeSrc(v.src);
      const alt = text(v.alt);
      return src && alt ? { t: "image", src, alt, width: dim(v.width), height: dim(v.height) } : null;
    }
    case "next": {
      const title = text(v.title);
      const body = text(v.body);
      return title && body ? { t: "next", title, body, link: v.link === undefined || v.link === null ? null : link(v.link) } : null;
    }
    case "links": {
      if (!Array.isArray(v.links)) return null;
      const links = v.links.slice(0, 8).flatMap((l) => {
        const x = link(l);
        return x ? [x] : [];
      });
      return links.length ? { t: "links", links } : null;
    }
    case "celebrate": {
      const title = text(v.title);
      return title ? { t: "celebrate", title: title.slice(0, 80), text: textOrNull(v.text) } : null;
    }
    case "divider":
      return { t: "divider" };
    default:
      return null;
  }
}

/** The blocks of a `view`, or null when it isn't a version this extension draws or holds nothing it can draw. */
export function parseBlocks(view: unknown): Block[] | null {
  if (!isObj(view) || view.v !== BLOCKS_VERSION || !Array.isArray(view.blocks)) return null;
  const out: Block[] = [];
  for (const b of view.blocks.slice(0, MAX_BLOCKS)) {
    const x = parseBlock(b);
    if (x) out.push(x);
  }
  return out.length ? out : null;
}

function anchor(doc: Document, l: BlockLink, cls?: string): HTMLAnchorElement {
  const a = el(doc, "a", cls, l.text);
  a.href = l.href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

/** A few squares of colour that fall once; still for anyone who asked for less motion (popup.css). */
function confetti(doc: Document): HTMLElement {
  const box = el(doc, "span", "confetti");
  box.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 18; i += 1) {
    const s = el(doc, "span");
    s.style.setProperty("--i", String(i));
    box.append(s);
  }
  return box;
}

function blockEl(doc: Document, b: Block): HTMLElement {
  switch (b.t) {
    case "kicker":
      return el(doc, "p", "kicker", b.text);
    case "heading":
      return el(doc, b.level === 3 ? "h3" : "h2", undefined, b.text);
    case "text":
      return el(doc, "p", b.muted ? "b-text muted" : "b-text", b.text);
    case "pill":
      return el(doc, "span", `pill tint-${b.tint}`, b.text);
    case "notice":
      return el(doc, "p", `notice tint-${b.tint}`, b.text);
    case "rows": {
      const dl = el(doc, "dl");
      for (const r of b.rows) {
        const dd = el(doc, "dd", undefined, r.value);
        if (r.note) dd.append(el(doc, "small", undefined, r.note));
        dl.append(el(doc, "dt", undefined, r.label), dd);
      }
      return dl;
    }
    case "stat": {
      const d = el(doc, "div", `b-stat${b.tint ? ` tint-${b.tint}` : ""}`);
      d.append(el(doc, "strong", undefined, b.value), el(doc, "span", undefined, b.label));
      return d;
    }
    case "bar": {
      const d = el(doc, "div", "b-bar");
      const pct = Math.round(b.share * 100);
      d.append(el(doc, "span", "b-bar-label", b.label));
      const track = el(doc, "span", "b-bar-track");
      track.setAttribute("role", "img");
      track.setAttribute("aria-label", `${b.label}: ${b.text ?? `${pct}%`}`);
      const fill = el(doc, "span", `b-bar-fill tint-${b.tint}`);
      fill.style.width = `${pct}%`;
      track.append(fill);
      d.append(track, el(doc, "span", "b-bar-text", b.text ?? `${pct}%`));
      return d;
    }
    case "timeline": {
      const ol = el(doc, "ol", "b-timeline");
      for (const i of b.items) {
        // The marker carries the colour (tl-*), never the row: a shared tint-* class would paint the whole row.
        const li = el(doc, "li", `${i.tint ? `tl-${i.tint}` : ""}${i.now ? " now" : ""}`.trim() || undefined);
        if (i.now) li.setAttribute("aria-current", "step");
        li.append(el(doc, "span", "when", i.when), doc.createTextNode(" "), el(doc, "span", "what", i.text));
        if (i.code) li.append(doc.createTextNode(" "), el(doc, "code", undefined, i.code));
        ol.append(li);
      }
      return ol;
    }
    case "steps": {
      const ol = el(doc, "ol", "b-steps");
      for (const i of b.items) {
        const li = el(doc, "li", i.state, i.text);
        if (i.state === "now") li.setAttribute("aria-current", "step");
        if (i.note) li.append(el(doc, "small", undefined, i.note));
        ol.append(li);
      }
      return ol;
    }
    case "image": {
      const img = el(doc, "img", "b-image");
      img.src = b.src;
      img.alt = b.alt;
      img.loading = "lazy";
      img.decoding = "async";
      if (b.width) img.width = b.width;
      if (b.height) img.height = b.height;
      return img;
    }
    case "next": {
      const n = el(doc, "div", "next");
      n.append(el(doc, "strong", undefined, `Next: ${b.title}`), doc.createTextNode(` ${b.body}`));
      if (b.link) n.append(doc.createTextNode(" "), anchor(doc, b.link));
      return n;
    }
    case "links": {
      const d = el(doc, "div", "links");
      for (const l of b.links) d.append(anchor(doc, l));
      return d;
    }
    case "celebrate": {
      const d = el(doc, "div", "b-celebrate");
      d.setAttribute("role", "status");
      d.append(confetti(doc), el(doc, "span", "stamp", b.title));
      if (b.text) d.append(el(doc, "p", undefined, b.text));
      return d;
    }
    case "asof":
      return el(doc, "p", "asof", b.text);
    case "divider":
      return el(doc, "hr", "b-divider");
  }
}

/** The blocks drawn into an element that already exists (a card with its own controls). */
export function blocksInto(doc: Document, parent: HTMLElement, blocks: readonly Block[]): void {
  for (const b of blocks) parent.append(blockEl(doc, b));
}

/** The blocks as one card. */
export function blocksEl(doc: Document, blocks: readonly Block[]): HTMLElement {
  const card = el(doc, "article", "card");
  blocksInto(doc, card, blocks);
  return card;
}
