/**
 * A sign-in or reset code: large, on one line at every width, and copied whole. The gaps between the groups of four are
 * spacing, never characters, so what's copied is the code alone.
 */
import { Section, Text } from "react-email";

import { MONO_STACK } from "./fonts";

export function CodeBox({ code }: { code: string }) {
  const groups = code.match(/.{1,4}/g) ?? [code];
  return (
    <Section className="em-card-bold" style={styles.box}>
      <Text className="em-text" style={styles.code}>
        {groups.map((g, i) => (
          <span key={i} style={i < groups.length - 1 ? styles.group : undefined}>
            {g}
          </span>
        ))}
      </Text>
    </Section>
  );
}

const styles = {
  box: { backgroundColor: "#fffffe", border: "2px solid #000001", padding: "20px 4px", margin: "0 0 20px 0", textAlign: "center" as const, boxShadow: "4px 4px 0 #2ECC40" },
  code: { fontFamily: MONO_STACK, color: "#000001", fontSize: "30px", fontWeight: 700 as const, lineHeight: "36px", whiteSpace: "nowrap" as const, margin: 0 },
  group: { marginRight: "8px" },
} as const;
