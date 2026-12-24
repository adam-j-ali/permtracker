import { Text } from "react-email";

import { termNotes } from "../../lib/emailTerms";
import { SANS_STACK } from "./QueueStamp";

/** One quiet line for each newcomer's term in these texts (src/lib/emailTerms.ts). */
export function TermNotes({ texts }: { texts: readonly (string | null | undefined)[] }) {
  return (
    <>
      {termNotes(texts).map((note) => (
        <Text key={note} className="em-text-secondary" style={style}>
          {note}
        </Text>
      ))}
    </>
  );
}

const style = {
  fontFamily: SANS_STACK,
  color: "#5A5A5A",
  fontSize: "14px",
  lineHeight: "20px",
  margin: "12px 0 0 0",
};
