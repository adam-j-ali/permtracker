/**
 * The top of every email: the one thing that happened, in large type, right under the black band.
 *
 * A status change fills it with that status's colour (the site's one colour code). An invitation, a confirmation or a
 * welcome gets a soft fill and one of the site's own drawings. A code, a security notice or a letter gets neither.
 *
 * The fills stay light in dark mode with ink on them, pinned by the `eh-*` rules in EmailLayout: ink on each is over
 * 4.5:1, and white on the lime would be 2.14:1. The drawings are decoration beside a title that says it all, so their
 * alt text is empty and the email reads the same with pictures off.
 */
import { Heading, Img, Section, Text } from "react-email";
import type * as React from "react";

import { SITE_URL } from "../../../convex/lib/links";
import type { CaseStatusTint } from "../../lib/statusTone";
import { EmailKeepWhole } from "./EmailKeepWhole";
import { SANS_STACK } from "./fonts";

export type HeroTint = CaseStatusTint | "lime" | "blue" | "sand" | "plain";

/** The drawings an email may carry: `public/images/email/<name>.png`, made by scripts/email_pictures.mjs. */
export type EmailPicture =
  | "bars"
  | "bell"
  | "date"
  | "employer"
  | "find"
  | "folder"
  | "gavel"
  | "month"
  | "news"
  | "practice"
  | "queue"
  | "signpost"
  | "wait";

export interface EmailHeroProps {
  /** The one thing this email says, as a sentence or a short phrase. The email's only h1. */
  title: string;
  /** One line under it: which case, whose, when. */
  line?: React.ReactNode;
  tint?: HeroTint;
  picture?: EmailPicture;
  /** A word of the title to print in red: what is gone, or will be. The title says it in words too. */
  red?: string;
}

/**
 * Each fill, light enough for ink. A status's is the site's own, but a denial opens soft: its strip carries the red.
 * The lime is always the solid one, never a pale green.
 */
export const HERO_FILL: Record<Exclude<HeroTint, "plain">, string> = {
  good: "#2ECC40",
  wait: "#F6C65B",
  aside: "#E8A33D",
  bad: "#FBE3DE",
  withdrawn: "#C3AEEB",
  flat: "#FAFAFA",
  lime: "#2ECC40",
  blue: "#DCE8FC",
  sand: "#FBEFD2",
};

/** 5.3:1 on the soft red, which stays light in dark mode. */
const RED_WORD = "#B3271A";

export function EmailHero({ title, line, tint = "plain", picture, red }: EmailHeroProps) {
  const plain = tint === "plain";
  const at = red ? title.indexOf(red) : -1;
  const words = (
    <>
      <Heading as="h1" className={plain ? "em-text" : "eh-ink"} style={styles.title}>
        {red && at >= 0 ? (
          <>
            {title.slice(0, at)}
            <span className="eh-red" style={{ color: RED_WORD }}>
              {red}
            </span>
            {title.slice(at + red.length)}
          </>
        ) : (
          <EmailKeepWhole>{title}</EmailKeepWhole>
        )}
      </Heading>
      {line ? (
        <Text className={plain ? "em-text-body" : "eh-ink"} style={styles.line}>
          {typeof line === "string" ? <EmailKeepWhole>{line}</EmailKeepWhole> : line}
        </Text>
      ) : null}
    </>
  );
  return (
    <Section
      className={plain ? "em-content eh-plain" : `eh eh-${tint}`}
      style={plain ? styles.plain : { ...styles.filled, backgroundColor: HERO_FILL[tint] }}
    >
      {picture ? (
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
          <tbody>
            <tr>
              <td style={styles.words}>{words}</td>
              <td width={PICTURE_WIDTH} style={styles.picture}>
                <Img
                  src={`${SITE_URL}/images/email/${picture}.png`}
                  width={PICTURE_WIDTH}
                  height={PICTURE_HEIGHT}
                  alt=""
                  style={styles.img}
                />
              </td>
            </tr>
          </tbody>
        </table>
      ) : (
        words
      )}
    </Section>
  );
}

export const PICTURE_WIDTH = 104;
export const PICTURE_HEIGHT = 84;

const edge = "2px solid #000001";
const styles = {
  filled: { borderLeft: edge, borderRight: edge, borderBottom: edge, padding: "24px" },
  plain: { backgroundColor: "#fffffe", borderLeft: edge, borderRight: edge, padding: "28px 24px 0 24px" },
  title: {
    fontFamily: SANS_STACK,
    color: "#000001",
    fontSize: "26px",
    fontWeight: 700 as const,
    lineHeight: "32px",
    letterSpacing: "-0.01em",
    margin: 0,
  },
  line: { fontFamily: SANS_STACK, color: "#1A1A1A", fontSize: "16px", lineHeight: "24px", margin: "8px 0 0 0" },
  words: { verticalAlign: "middle" as const },
  picture: { width: "104px", paddingLeft: "16px", verticalAlign: "middle" as const },
  img: { display: "block", border: 0 },
} as const;
