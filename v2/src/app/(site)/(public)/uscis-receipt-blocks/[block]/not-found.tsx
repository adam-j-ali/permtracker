import type { Metadata } from "next";

import { NotFoundBody } from "@/components/layout/NotFoundBody";

/** A receipt block, or a range of numbers, that can't be on a USCIS notice, and what to check in the one typed. */
export const metadata: Metadata = {
  title: "Not a USCIS receipt block",
  robots: { index: false, follow: false },
};

export default function ReceiptBlockNotFound() {
  return (
    <NotFoundBody
      title="That isn't a USCIS receipt block"
      lead="A paper receipt starts with its center's three letters, then the fiscal year USCIS received it. A year that hasn't started can't be on a notice yet, so check the two digits after the letters. An online receipt starts with IOE."
    />
  );
}
