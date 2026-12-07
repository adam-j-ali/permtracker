import type { Metadata } from "next";

import { AcceptInvitationClient } from "./AcceptInvitationClient";

export const metadata: Metadata = {
  title: "A case shared with you",
  robots: { index: false, follow: false },
};

/** The page an invitation to a shared case opens: its key rides after the `#`, read in the browser only. */
export default function AcceptInvitationPage() {
  return <AcceptInvitationClient />;
}
