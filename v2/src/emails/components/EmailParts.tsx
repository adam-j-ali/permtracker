/**
 * The parts every email's body is made of, under its EmailHero: a paragraph, the one main button, a second plain link,
 * the facts of one thing, and the one next step. Type is 16px, small print 14px, and a link or button on its own line
 * is at least 44px tall.
 */
import { Img, Link, Section, Text } from "react-email";
import type * as React from "react";

import { EmailButton } from "./EmailButton";
import { EmailKeepWhole } from "./EmailKeepWhole";
import { MONO_STACK, SANS_STACK } from "./fonts";

const kept = (children: React.ReactNode) =>
  typeof children === "string" ? <EmailKeepWhole>{children}</EmailKeepWhole> : children;

/** A paragraph at reading size. */
export function Para({ children }: { children: React.ReactNode }) {
  return (
    <Text className="em-text-body" style={styles.para}>
      {kept(children)}
    </Text>
  );
}

/** "Hi Jordan," on its own line, first under the hero. */
export function Greeting({ name }: { name: string }) {
  return <Para>{`Hi ${name},`}</Para>;
}

/** A sentence with the things the reader picked marked in lime, the colour of a picked option on the site. */
export function Picked({ sentence, picks }: { sentence: string; picks: readonly string[] }) {
  const parts: React.ReactNode[] = [];
  let rest = sentence;
  for (const pick of picks) {
    const at = rest.indexOf(pick);
    if (at < 0) continue;
    parts.push(
      <EmailKeepWhole key={parts.length}>{rest.slice(0, at)}</EmailKeepWhole>,
      <strong key={parts.length + 1} className="em-pick" style={styles.pick}>
        <EmailKeepWhole>{pick}</EmailKeepWhole>
      </strong>,
    );
    rest = rest.slice(at + pick.length);
  }
  parts.push(<EmailKeepWhole key="rest">{rest}</EmailKeepWhole>);
  return <Para>{parts}</Para>;
}

/** Who the mail is from, on the notes that read as a letter. */
export function SignOff({ children = "The PERM Tracker team" }: { children?: React.ReactNode }) {
  return (
    <Text className="em-text" style={styles.signOff}>
      {children}
    </Text>
  );
}

/** A quieter line: when we read something, what happens if they ignore it. */
export function Small({ children }: { children: React.ReactNode }) {
  return (
    <Text className="em-text-secondary" style={styles.small}>
      {kept(children)}
    </Text>
  );
}

/** A heading for a second part of the email; `big` over a part that has headings of its own. */
export function PartTitle({ children, big = false }: { children: string; big?: boolean }) {
  return (
    <Text className="em-text" style={big ? styles.partTitleBig : styles.partTitle}>
      <EmailKeepWhole>{children}</EmailKeepWhole>
    </Text>
  );
}

/** The email's one main button, full width on a phone. */
export function MainButton({ href, children }: { href: string; children: string }) {
  return (
    <Section style={styles.button}>
      <EmailButton href={href}>
        <EmailKeepWhole>{children}</EmailKeepWhole>
      </EmailButton>
    </Section>
  );
}

/** A link on its own line, 44px tall. */
export function LineLink({ href, children }: { href: string; children: string }) {
  return (
    <Text style={styles.linkRow}>
      <Link href={href} className="em-link-strong" style={styles.link}>
        <EmailKeepWhole>{children}</EmailKeepWhole>
      </Link>
    </Text>
  );
}

/** The line under a hero: what the case is, then its number in the data face. */
export function WhichCase({ what, number }: { what?: string | null; number?: string | null }) {
  return (
    <>
      {what ? (
        <>
          {what}
          <br />
        </>
      ) : null}
      {number ? <span style={styles.caseNumber}>{number}</span> : null}
    </>
  );
}

/** What one thing is, a label over each value. `mono` is for a number people copy. */
export function Facts({ rows }: { rows: readonly { label: string; value: React.ReactNode; mono?: boolean }[] }) {
  return (
    <Section style={styles.facts}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.label}>
              <td className="em-divider" style={i === 0 ? styles.factFirst : styles.fact}>
                <span className="em-text-secondary" style={styles.factLabel}>
                  {r.label}
                </span>{" "}
                <span className="em-text" style={r.mono ? styles.factMono : styles.factValue}>
                  {kept(r.value)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/**
 * Several things that happened, one row each: a coloured edge (the status colour code, never the only sign), a small
 * line, and what happened as the row's own 44px link.
 */
export function ItemList({ items }: { items: readonly { mark?: string; over?: string; title: string; href?: string; body?: string; note?: string }[] }) {
  return (
    <Section style={items.some((it) => it.mark) ? styles.itemsMarked : styles.items}>
      {items.map((it, i) => (
        <table key={i} role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} className="em-divider" style={i === 0 ? undefined : styles.item}>
          <tbody>
            <tr>
              {it.mark ? <td width={8} style={{ width: "8px", backgroundColor: it.mark }}>&nbsp;</td> : null}
              <td style={it.mark ? styles.itemMarked : styles.itemPlain}>
                {it.over ? (
                  <Text className="em-text-secondary" style={styles.itemOver}>
                    <EmailKeepWhole>{it.over}</EmailKeepWhole>
                  </Text>
                ) : null}
                {it.href ? (
                  <Link href={it.href} className="em-link-strong" style={styles.itemLink}>
                    <EmailKeepWhole>{it.title}</EmailKeepWhole>
                  </Link>
                ) : (
                  <Text className="em-text" style={styles.itemTitle}>
                    <EmailKeepWhole>{it.title}</EmailKeepWhole>
                  </Text>
                )}
                {it.body ? (
                  <Text className="em-text-body" style={styles.itemBody}>
                    <EmailKeepWhole>{it.body}</EmailKeepWhole>
                  </Text>
                ) : null}
                {it.note ? (
                  <Text className="em-text-secondary" style={styles.itemOver}>
                    <EmailKeepWhole>{it.note}</EmailKeepWhole>
                  </Text>
                ) : null}
              </td>
            </tr>
          </tbody>
        </table>
      ))}
    </Section>
  );
}

export interface FeatureCard {
  /** A picture of the page across the card, or a drawing beside the words on a colour. */
  look: { src: string; alt: string } | { drawing: string; side: "left" | "right"; ground: string };
  title: string;
  body: string;
  href: string;
  button: string;
}
/** The width a page's picture is shown at in a wide window; the files are twice it (1104 pixels). */
const FEATURE_WIDTH = 552;

/** Features to try, a card each: how it looks, what it does and a button to it. The first card's button is the lime one. */
export function FeatureCards({ cards }: { cards: readonly FeatureCard[] }) {
  return (
    <>
      {cards.map(({ look, ...c }, i) => {
        const words = (
          <td style={styles.featureWords}>
            <Text className="em-text" style={styles.featureTitle}>
              <EmailKeepWhole>{c.title}</EmailKeepWhole>
            </Text>
            <Text className="em-text-body" style={styles.nextBody}>
              <EmailKeepWhole>{c.body}</EmailKeepWhole>
            </Text>
            <EmailButton href={c.href} variant={i === 0 ? "primary" : "outline"}>
              <EmailKeepWhole>{c.button}</EmailKeepWhole>
            </EmailButton>
          </td>
        );
        const beside = "drawing" in look ? look : null;
        const drawing = beside ? (
          <td
            className="em-aside"
            width={128}
            style={{ ...styles.featureDrawing, backgroundColor: beside.ground, [beside.side === "left" ? "borderRight" : "borderLeft"]: "2px solid #000001" }}
          >
            <Img src={beside.drawing} alt="" width={104} height={84} style={styles.featureDrawn} />
          </td>
        ) : null;
        return (
          <Section key={c.title} className="ns-box" style={styles.feature}>
            {"src" in look ? (
              <Link href={c.href}>
                <Img src={look.src} alt={look.alt} width={FEATURE_WIDTH} style={styles.featurePicture} />
              </Link>
            ) : null}
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
              <tbody>
                <tr>
                  {beside?.side === "left" ? drawing : null}
                  {words}
                  {beside?.side === "right" ? drawing : null}
                </tr>
              </tbody>
            </table>
          </Section>
        );
      })}
    </>
  );
}

/** The one next step: what it is, why, and one button, or none when the step is to reply. An email carries at most one. */
export function NextStep({ title, body, ...go }: { title: string; body: string } & ({ href: string; button: string } | { href?: undefined })) {
  return (
    <Section className="ns-box" style={styles.next}>
      <Text className="em-text" style={styles.nextTitle}>
        <EmailKeepWhole>{title}</EmailKeepWhole>
      </Text>
      <Text className="em-text-body" style={go.href === undefined ? styles.nextBodyLast : styles.nextBody}>
        <EmailKeepWhole>{body}</EmailKeepWhole>
      </Text>
      {go.href === undefined ? null : (
        <EmailButton href={go.href} variant="outline">
          <EmailKeepWhole>{go.button}</EmailKeepWhole>
        </EmailButton>
      )}
    </Section>
  );
}

const styles = {
  para: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "25px", margin: "0 0 16px 0" },
  pick: { backgroundColor: "#2ECC40", color: "#000001", fontWeight: 700 as const, padding: "1px 5px" },
  signOff: { fontFamily: SANS_STACK, color: "#000001", fontSize: "16px", fontWeight: 600 as const, lineHeight: "24px", margin: "20px 0 0 0" },
  small: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "21px", margin: "0 0 12px 0" },
  partTitle: { fontFamily: SANS_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "24px", margin: "0 0 8px 0" },
  partTitleBig: { fontFamily: SANS_STACK, color: "#000001", fontSize: "22px", fontWeight: 700 as const, lineHeight: "28px", margin: "0 0 4px 0" },
  button: { margin: "4px 0 20px 0" },
  linkRow: { margin: 0 },
  link: {
    fontFamily: SANS_STACK,
    color: "#000001",
    fontSize: "16px",
    fontWeight: 600 as const,
    lineHeight: "22px",
    textDecorationLine: "underline" as const,
    display: "inline-block",
    padding: "11px 0",
  },
  facts: { margin: "0 0 10px 0" },
  factFirst: { padding: "0 0 10px 0" },
  fact: { padding: "10px 0", borderTop: "1px solid #D9D9D9" },
  factLabel: { display: "block", fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px" },
  factValue: { display: "block", fontFamily: SANS_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "25px" },
  caseNumber: { fontFamily: MONO_STACK, fontWeight: 700 as const },
  factMono: { display: "block", fontFamily: MONO_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "25px" },
  items: { margin: "0 0 10px 0" },
  itemsMarked: { margin: "0 0 20px 0" },
  item: { borderTop: "1px solid #D9D9D9" },
  itemMarked: { padding: "10px 0 10px 14px" },
  itemPlain: { padding: "10px 0" },
  itemOver: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px", margin: 0 },
  itemTitle: { fontFamily: SANS_STACK, color: "#000001", fontSize: "16px", fontWeight: 700 as const, lineHeight: "23px", margin: 0 },
  itemLink: {
    fontFamily: SANS_STACK,
    color: "#000001",
    fontSize: "16px",
    fontWeight: 700 as const,
    lineHeight: "24px",
    textDecorationLine: "underline" as const,
    display: "block",
    padding: "10px 0",
  },
  itemBody: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "24px", margin: "2px 0 0 0" },
  feature: { border: "2px solid #000001", margin: "0 0 24px 0", padding: 0 },
  featurePicture: { display: "block", width: "100%", height: "auto", border: 0, borderBottom: "2px solid #000001" },
  featureWords: { padding: "18px 16px 20px 16px", verticalAlign: "middle" as const },
  featureDrawing: { width: "128px", padding: "0 10px", textAlign: "center" as const, verticalAlign: "middle" as const },
  featureDrawn: { display: "block", border: 0, margin: "0 auto" },
  featureTitle: { fontFamily: SANS_STACK, color: "#000001", fontSize: "20px", fontWeight: 700 as const, lineHeight: "26px", margin: "0 0 6px 0" },
  next: { backgroundColor: "#F1F1F3", border: "2px solid #000001", padding: "18px", margin: "16px 0 24px 0" },
  nextTitle: { fontFamily: SANS_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "24px", margin: "0 0 4px 0" },
  nextBodyLast: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "24px", margin: 0 },
  nextBody: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "24px", margin: "0 0 14px 0" },
} as const;
