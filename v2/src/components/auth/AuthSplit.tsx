import Link from "next/link";
import type { ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

export interface AuthFigure {
  label: string;
  value: string;
}

/**
 * The sign-in and sign-up pages: a picture and where DOL is on the left, the form on the right. It fills the screen under
 * the header, so it cancels the auth layout's own padding on every side but the one that reserves the header's height,
 * and takes that height in svh: dvh grew the page as a phone's toolbars slid away mid-scroll. 13:12 with a floor of 28rem
 * keeps the form usable on a narrow laptop. The form is first in the markup, so it's on top below `lg` and a page painted
 * part way through never shows the picture band there and then pushes it down; from `lg` the band takes the left column.
 */
export function AuthSplit({ label, picture, figures, figuresTitle, form }: { label: string; picture: ReactNode; figures: AuthFigure[]; figuresTitle: string; form: ReactNode }): ReactNode {
  return (
    <div
      className="-mx-4 -mb-8 flex flex-col sm:-mx-8 sm:-mb-12 lg:grid lg:grid-cols-[minmax(0,13fr)_minmax(28rem,12fr)] lg:items-stretch"
      style={{ marginTop: "calc(-1 * var(--auth-pad-top, 1.5rem))", minHeight: "calc(100svh - var(--site-header-h))" }}
    >
      {/* From the top of its column, so it lines up with the picture beside it. */}
      <div className="flex items-start justify-center px-4 py-6 sm:px-6 sm:py-12 lg:px-10 lg:py-16">{form}</div>{" "}

      {/* A band the full height of the row. From `lg` it holds at the top: the form beside it can be taller than a laptop's screen. */}
      <section
        aria-label={label}
        className="flex flex-col items-center justify-center border-t-2 border-foreground bg-tint px-6 py-12 text-foreground sm:px-10 lg:order-first lg:justify-start lg:border-r-2 lg:border-t-0 lg:py-16"
        // A faint grid under the pictures, the squared paper the app's cards sit on.
        style={{
          backgroundImage: "linear-gradient(rgb(20 20 20 / 0.06) 1px, transparent 1px), linear-gradient(90deg, rgb(20 20 20 / 0.06) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      >
        <div className="w-full max-w-xl lg:sticky lg:top-24">
          {picture}{" "}
          {figures.length > 0 ? (
            <div className="mt-10 border-t-2 border-border pt-6">
              <p className="text-base font-semibold text-muted-foreground">{figuresTitle}</p>{" "}
              <dl className={cn("mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0", figures.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
                {figures.map((f) => (
                  <div key={f.label} className="flex flex-col-reverse justify-end">
                    <dt className="mt-1 text-sm leading-snug text-muted-foreground">{keepWhole(f.label)}</dt>{" "}
                    <dd className="font-heading text-2xl font-bold leading-none">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}{" "}
          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            Looking up a case number needs no account.{" "}
            <Link href="/perm-case-status" className="link">
              Check a case
            </Link>
            .
          </p>
        </div>
      </section>
    </div>
  );
}
