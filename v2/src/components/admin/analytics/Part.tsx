import type { ReactNode } from "react";

import { CARD_TITLE } from "@/lib/pageTitle";

/** One part of the Analytics tab: a heading, a line saying what it shows, and the part itself. */
export function Part({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-2 border-border bg-card p-4 shadow-hard sm:p-6">
      <h2 id={id} className={CARD_TITLE}>
        {title}
      </h2>{" "}
      {note ? <p className="mt-1 text-sm text-muted-foreground">{note}</p> : null}{" "}
      <div className="mt-4">{children}</div>
    </section>
  );
}
