/**
 * "What comes next": the steps after the one an email reports, each a bold title, one or two short sentences and its
 * one link. The step marked `button` (the onward alert) goes last, boxed, as the email's one next step.
 *
 * The words and links come from convex/lib/alertNextSteps.ts, which the plain-text part reads too (`nextStepsText`),
 * so the two parts never differ.
 */
import { Section, Text } from "react-email";

import type { NextSteps } from "../../../convex/lib/alertNextSteps";
import { termNotes, stepTexts } from "../../lib/emailTerms";
import { EmailKeepWhole } from "./EmailKeepWhole";
import { LineLink, NextStep, PartTitle, Small } from "./EmailParts";
import { SANS_STACK } from "./QueueStamp";
import { StepStrip, type StripStep } from "./StepStrip";

export interface NextStepsBlockProps {
  next: NextSteps;
  /** The block's heading. */
  heading?: string;
  /** The road, drawn above the steps: what's done, what's next, what's ahead. */
  road?: readonly StripStep[] | null;
}

export function NextStepsBlock({ next, heading = "What comes next", road = null }: NextStepsBlockProps) {
  const boxed = next.steps.find((s) => s.button && s.link);
  return (
    <Section style={styles.wrap}>
      <PartTitle>{heading}</PartTitle>
      {road ? <StepStrip steps={road} /> : null}
      {next.steps
        .filter((s) => s !== boxed)
        .map((s) => (
          <Section key={s.title} style={styles.step}>
            <Text className="em-text-body" style={styles.body}>
              <strong className="em-text" style={styles.title}>
                <EmailKeepWhole>{s.title}</EmailKeepWhole>
              </strong>{" "}
              <EmailKeepWhole>{s.body}</EmailKeepWhole>
            </Text>
            {s.link ? <LineLink href={s.link.href}>{s.link.text}</LineLink> : null}
          </Section>
        ))}
      {next.links.map((l) => (
        <LineLink key={l.href} href={l.href}>
          {l.text}
        </LineLink>
      ))}
      {boxed?.link ? <NextStep title={boxed.title} body={boxed.body} href={boxed.link.href} button={boxed.link.text} /> : null}
      {termNotes(stepTexts(next)).map((note) => (
        <Small key={note}>{note}</Small>
      ))}
    </Section>
  );
}

const styles = {
  wrap: { margin: "0 0 8px 0" },
  step: { margin: "0 0 8px 0" },
  title: { display: "block", color: "#000001" },
  body: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "24px", margin: 0 },
} as const;
