import type { Metadata } from "next";

import { JoinTeamClient } from "./JoinTeamClient";

export const metadata: Metadata = {
  title: "Join a team",
  robots: { index: false, follow: false },
};

/** The page a team invitation opens: its key rides after the `#`, read in the browser only. */
export default function JoinTeamPage() {
  return <JoinTeamClient />;
}
