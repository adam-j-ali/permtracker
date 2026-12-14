/**
 * The social card for an entity page (an employer, a law firm, an occupation), 1200x630, as a JPEG.
 *
 * A card never carries a live figure: a link preview is cached for weeks, and a count or a rate set in type is
 * wrong by the time anyone reads it (the page cards hold the same rule with `"mask": "figures"`). So these take a
 * name and nothing else, and the type says so: no count can be passed in. What the card shows is a picture of
 * what the page holds, drawn in the site's own way: a manila case folder with papers in it, the kind's icon on
 * its face, the house ink edge and lime offset, and the name beside it in the heading face, over the black footer
 * every page card has.
 */
import { BriefcaseIcon, BuildingsIcon, ScalesIcon } from "@phosphor-icons/react/ssr";
import { ImageResponse } from "next/og";

import { asJpeg, CARD, CARD_COLOR, CARD_FOOT, CARD_MARGIN, CardFooter, cardText, loadCardFonts, TEXT_FACE, Words } from "@/lib/cardKit";
import type { EntityKind } from "@/lib/entityPayload";
import { svgMarkup } from "@/lib/svgMarkup";

export const ENTITY_OG_SIZE = CARD;

/** What the page is, in the words the site's menus use, and the icon the site gives it. */
type CardIcon = typeof BuildingsIcon;

const KIND: Record<EntityKind, { label: string; Icon: CardIcon }> = {
  employer: { label: "Employer", Icon: BuildingsIcon },
  attorney: { label: "Law firm", Icon: ScalesIcon },
  occupation: { label: "Occupation", Icon: BriefcaseIcon },
};

/** The longest name a card prints, cut at a word, so a university's full legal name still fits its column. */
const MAX_NAME = 80;

export function cardName(raw: string): string {
  const name = cardText(raw);
  if (name.length <= MAX_NAME) return name;
  const cut = name.slice(0, MAX_NAME + 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > 40 ? cut.slice(0, at) : name.slice(0, MAX_NAME)).replace(/[\s,.;:-]+$/, "")}...`;
}

/** A name fills its column: one big line for "Google LLC", four smaller ones for a long legal name. */
function nameSize(name: string): number {
  const n = name.length;
  return n <= 12 ? 80 : n <= 22 ? 68 : n <= 36 ? 58 : n <= 56 ? 50 : 44;
}

/** The kind's Phosphor icon as an SVG data URL: Satori draws an img, never a React icon component. */
function iconSrc(Icon: CardIcon, size: number): string {
  const svg = svgMarkup(<Icon size={size} weight="duotone" color={CARD_COLOR.ink} />);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

const EDGE = `3px solid ${CARD_COLOR.ink}`;
const OFFSET = `12px 12px 0 0 ${CARD_COLOR.lime}`;

/** A sheet of paper standing in the folder, its lines drawn as grey bars, the way a masked figure is. */
function Sheet({ left, top, width, lines }: { left: number; top: number; width: number; lines: number[] }) {
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        width,
        height: 200,
        display: "flex",
        flexDirection: "column",
        padding: "22px 26px",
        backgroundColor: CARD_COLOR.white,
        border: EDGE,
      }}
    >
      {lines.map((w, i) => (
        <div key={i} style={{ display: "flex", width: `${w}%`, height: 12, marginBottom: 14, backgroundColor: "#C9C9C9" }} />
      ))}
    </div>
  );
}

/** The folder: its back with the tab, two papers in it, and its front with the kind's icon. */
function Folder({ Icon }: { Icon: CardIcon }) {
  const W = 452;
  const H = 384;
  const FRONT = 178;
  return (
    <div style={{ position: "absolute", left: 1200 - CARD_MARGIN - 12 - W, top: 64, width: W, height: H, display: "flex" }}>
      {/* The back panel and its tab. */}
      <div style={{ position: "absolute", left: 0, top: 0, width: 176, height: 60, backgroundColor: CARD_COLOR.folder, border: EDGE }} />
      <div style={{ position: "absolute", left: 0, top: 44, width: W, height: H - 44, backgroundColor: CARD_COLOR.folder, border: EDGE, boxShadow: OFFSET }} />
      {/* The tab's join: the back panel's top edge stops where the tab begins. */}
      <div style={{ position: "absolute", left: 3, top: 40, width: 170, height: 10, backgroundColor: CARD_COLOR.folder }} />
      <Sheet left={52} top={70} width={W - 92} lines={[62, 88, 74]} />
      <Sheet left={28} top={108} width={W - 60} lines={[48, 82, 66]} />
      {/* The front panel, with the icon on its face. */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: FRONT,
          width: W,
          height: H - FRONT,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: CARD_COLOR.folder,
          border: EDGE,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws a plain img; next/image has no meaning here */}
        <img src={iconSrc(Icon, 168)} alt="" width={168} height={168} />
      </div>
    </div>
  );
}

/** The card's layout, apart from rendering, so a test can read every word it holds. */
export function entityCardElement(kind: EntityKind, rawName: string) {
  return labelledCardElement(KIND[kind].label, KIND[kind].Icon, rawName);
}

/** The same card for a page that isn't one entity (a state's H-1B employers): a line saying what it is, and a name. */
export function labelledCardElement(label: string, Icon: CardIcon, rawName: string) {
  const name = cardName(rawName);
  const size = nameSize(name);
  const column = 1200 - CARD_MARGIN - 12 - 452 - 48 - CARD_MARGIN;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        backgroundColor: CARD_COLOR.paper,
        color: CARD_COLOR.ink,
        fontFamily: TEXT_FACE,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: CARD_MARGIN,
          top: 0,
          width: column,
          height: CARD.height - CARD_FOOT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: CARD_COLOR.softInk }}>{label}</div>
        <Words text={name} size={size} maxWidth={column} style={{ marginTop: 14, lineHeight: 1.04 }} />
      </div>
      <Folder Icon={Icon} />
      <CardFooter />
    </div>
  );
}

/** The card for one employer, law firm or occupation page: its kind and its name, and no figure. */
export async function generateEntityOG(kind: EntityKind, name: string): Promise<Response> {
  return asJpeg(new ImageResponse(entityCardElement(kind, name), { ...CARD, fonts: await loadCardFonts() }));
}

/** The labelled card as an image: what the page is and its name, and no figure. */
export async function generateLabelledOG(label: string, Icon: CardIcon, name: string): Promise<Response> {
  return asJpeg(new ImageResponse(labelledCardElement(label, Icon, name), { ...CARD, fonts: await loadCardFonts() }));
}
