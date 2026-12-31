import { IntentLink } from "@/components/ui/intent-link";
import type { ReactNode } from "react";

import { CARD_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SectionFold } from "@/components/ui/section-fold";

/**
 * One tile of a board: its claim as the heading (the figure first), then its
 * picture, then where to go for the whole of it. The numbers board and the
 * wage-request page share it, so a compact card looks the same everywhere and
 * its "more" link leads to the full page (owner, Oct 31 2026: the important
 * thing first, the rest a click away).
 */
export function Tile({
  id,
  kicker,
  figure,
  claim,
  sub,
  children,
  foot,
  more,
  action,
  object = false,
  level = 2,
  className,
  foldOnPhone,
  foldOnWide = false,
  closed,
}: {
  id: string;
  /** What the tile is about, named above its figure, where a board holds many subjects ("I-140", "Asylum"). */
  kicker?: ReactNode;
  figure?: ReactNode;
  claim: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  foot?: ReactNode;
  more?: { href: string; label: string };
  /** The tile's one button, after everything else. */
  action?: ReactNode;
  object?: boolean;
  /** The heading's level: a tile inside a section with its own heading sits a level under it. */
  level?: 2 | 3 | 4;
  className?: string;
  /** On a phone the picture and its note sit behind this line, which says what they show. */
  foldOnPhone?: string;
  /** With `foldOnPhone`: shut on a computer too. */
  foldOnWide?: boolean;
  /**
   * The whole tile as one closed line: its title, and the line that says its figure. `open` keeps its picture in sight,
   * on a computer alone or at every width, for the few a page is opened for.
   */
  closed?: { title: string; line: string; open?: "wide" | "always" };
}) {
  const Heading = level === 4 ? "h4" : level === 3 ? "h3" : "h2";
  const picture = (
    <>
      {children ? <div className="mt-5 flex flex-1 flex-col">{children}</div> : null}{" "}
      {foot ? <div className="mt-4 text-sm leading-relaxed text-muted-foreground">{foot}</div> : null}
    </>
  );
  const links = (
    <>
      {more ? (
        <p className="mt-4">
          <IntentLink href={more.href} className="link inline-flex min-h-[44px] items-center text-base font-semibold">
            {keepWhole(more.label)}
          </IntentLink>
        </p>
      ) : null}{" "}
      {action ? <div className="mt-5">{action}</div> : null}
    </>
  );
  if (closed) {
    const note = sub && sub !== closed.line ? <p className="mt-2 text-base text-soft">{sub}</p> : null;
    if (closed.open === "always") {
      return (
        <section id={id} aria-labelledby={`${id}-h`} className={cn("scroll-mt-24", className)}>
          <h2 id={`${id}-h`} className={CARD_TITLE}>
            {closed.title}
          </h2>{" "}
          <p className="mt-1 text-base leading-snug text-soft">{closed.line}</p> {note} {picture} {links}
        </section>
      );
    }
    return (
      <div id={id} className={cn("scroll-mt-24", className)}>
        <SectionFold foldOnWide={!closed.open} headingId={`${id}-h`} title={closed.title} line={closed.line} headingClass="text-lg sm:text-xl">
          {closed.open ? <p className="mt-1 text-base leading-snug text-soft max-sm:hidden">{closed.line}</p> : null} {note} {picture} {links}
        </SectionFold>
      </div>
    );
  }
  return (
    <section
      aria-labelledby={`${id}-h`}
      className={cn("flex min-w-0 flex-col p-5 sm:p-6", object ? "object bg-card" : "bg-tint", className)}
    >
      <Heading id={`${id}-h`} className="scroll-mt-24 font-heading">
        {kicker !== undefined ? (
          <>
            <span className="mb-2 block text-base font-semibold text-soft">{kicker}</span>{" "}
          </>
        ) : null}
        {figure !== undefined ? (
          <span className="block text-4xl font-bold leading-none tabular-nums">{figure}</span>
        ) : null}{" "}
        <span className={cn("block font-bold", figure !== undefined ? "mt-2 text-xl" : "text-2xl")}>{claim}</span>
      </Heading>{" "}
      {sub ? <p className="mt-2 text-base text-soft">{sub}</p> : null}{" "}
      {foldOnPhone ? (
        <PhoneFold
          phoneOnly
          anchored
          plain
          shutOn={foldOnWide ? "both" : "phone"}
          className="mt-3 sm:mt-0 sm:flex sm:flex-1 sm:flex-col sm:[&::details-content]:flex sm:[&::details-content]:flex-1 sm:[&::details-content]:flex-col"
          title={<span className="py-1 text-base font-semibold underline underline-offset-4">{foldOnPhone}</span>}
        >
          {picture}
        </PhoneFold>
      ) : (
        picture
      )}{" "}
      {links}
    </section>
  );
}
