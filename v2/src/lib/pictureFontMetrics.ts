/**
 * How wide each printable ASCII letter is in the three faces the share pictures draw with (public/fonts: Space Grotesk
 * 700, Inter 500, Inter 700, the files the social cards use), in thousandths of the font size, space (32) to tilde
 * (126). Both painters of a picture (a canvas in the browser, an SVG on the server) place text by these numbers, so the
 * two can't wrap a line differently, and neither has to measure.
 *
 * Read from each file's own advance widths with fontTools (hmtx over unitsPerEm). The files carry ASCII only, so a
 * picture's words are held to ASCII too (`asciiOnly`, below). Kerning only tightens a line, so a width
 * from this table is never short.
 */
export type PictureFont = "heading" | "body" | "bold";

// prettier-ignore
const WIDTHS: Record<PictureFont, readonly number[]> = {
  heading: [254, 298, 514, 636, 606, 758, 591, 294, 398, 390, 540, 620, 294, 432, 298, 388, 648, 452, 594, 608, 636, 600, 618, 554, 600, 618, 298, 298, 620, 620, 620, 578, 1014, 634, 664, 644, 666, 554, 534, 662, 656, 264, 610, 626, 542, 882, 670, 676, 604, 676, 632, 606, 588, 672, 618, 898, 644, 624, 576, 358, 388, 358, 620, 620, 296, 578, 638, 586, 638, 577, 436, 638, 616, 266, 268, 564, 266, 854, 616, 612, 638, 638, 396, 524, 456, 616, 548, 784, 592, 616, 518, 466, 258, 466, 620],
  body: [267, 304, 494, 639, 646, 993, 653, 313, 369, 369, 521, 667, 303, 462, 303, 370, 646, 415, 616, 627, 656, 603, 630, 571, 629, 630, 303, 315, 667, 667, 667, 527, 982, 709, 657, 733, 722, 603, 589, 748, 745, 272, 575, 688, 565, 913, 756, 767, 642, 769, 648, 646, 653, 740, 709, 1003, 701, 696, 641, 369, 370, 369, 477, 463, 337, 568, 618, 577, 618, 587, 379, 620, 602, 252, 252, 559, 252, 888, 602, 604, 618, 618, 387, 539, 340, 602, 575, 829, 557, 575, 559, 440, 346, 440, 667],
  bold: [237, 338, 552, 649, 655, 1016, 672, 339, 377, 377, 559, 679, 334, 468, 334, 388, 674, 431, 630, 646, 676, 622, 649, 582, 651, 649, 334, 343, 679, 679, 679, 560, 1016, 747, 662, 740, 722, 607, 587, 750, 747, 281, 584, 719, 565, 932, 762, 771, 648, 777, 657, 655, 667, 732, 747, 1038, 738, 731, 664, 377, 388, 377, 487, 476, 365, 581, 630, 588, 630, 596, 398, 632, 623, 271, 271, 580, 271, 913, 623, 613, 630, 630, 407, 560, 366, 623, 600, 850, 580, 602, 573, 469, 372, 469, 679],
};

/** The widest letter in each face, for anything outside the table (never drawn: the words are ASCII). */
const WIDEST: Record<PictureFont, number> = { heading: 1014, body: 1003, bold: 1038 };

/** The width of `text` set in `font` at `size` pixels. */
export function textWidth(font: PictureFont, size: number, text: string): number {
  const table = WIDTHS[font];
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    units += c >= 32 && c <= 126 ? table[c - 32]! : WIDEST[font];
  }
  return (units * size) / 1000;
}

/** `text` broken into lines no wider than `width`, at spaces. A single word wider than the line keeps a line of its own. */
export function wrapText(font: PictureFont, size: number, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ").filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(font, size, next) > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Strip accents and drop anything else outside printable ASCII, so the picture's fonts draw every letter. */
export function asciiOnly(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
