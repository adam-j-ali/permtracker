import { Link, Text } from "react-email";

import type { AlertUseOffer } from "../../../convex/lib/alertUses";
import { SANS_STACK } from "./QueueStamp";

/** One line asking whether an alert may tell a new thing too, and the link that says yes (convex/lib/alertUses.ts). */
export function OfferLine({ offer }: { offer: AlertUseOffer | null }) {
  if (!offer) return null;
  return (
    <Text className="em-text" style={{ fontFamily: SANS_STACK, color: "#000001", fontSize: "16px", lineHeight: "24px", margin: "24px 0 0 0" }}>
      {`${offer.text} `}
      <Link href={offer.href} className="em-link-strong" style={{ color: "#000001", fontWeight: 700, textDecoration: "underline", whiteSpace: "nowrap" }}>
        {offer.link}
      </Link>
    </Text>
  );
}
