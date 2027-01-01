"use client";

import { useEffect, useRef, useState } from "react";
import { QuestionIcon, XIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CaseRoad } from "@/lib/perm";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * The case form's help: a panel with its own scroll, open beside the form on a computer while it's filled in, and over
 * it on a phone. Closed, it's out of the keyboard's and a screen reader's reach. Escape or Close shuts it and hands the
 * focus back to the button that opened it.
 *
 * The PERM steps are explained only to a case that has them. `road` is the case's (null for an H-1B or H-2 case): one
 * that starts at its I-140 gets that section alone, and any other kind gets how the form works and what its marks mean.
 */
export function FormHelpPanel({ road }: { road: CaseRoad | null }) {
  const perm = road === "perm";
  const [isOpen, setIsOpen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const closer = useRef<HTMLButtonElement>(null);

  const open = (e: React.MouseEvent<HTMLButtonElement>) => {
    opener.current = e.currentTarget;
    setIsOpen(true);
  };
  const close = () => {
    setIsOpen(false);
    opener.current?.focus();
  };
  useEffect(() => {
    if (isOpen) closer.current?.focus();
  }, [isOpen]);

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 md:hidden" onClick={open} aria-expanded={isOpen}>
        <QuestionIcon aria-hidden /> Help with this form
      </Button>
      <button
        type="button"
        onClick={open}
        aria-expanded={isOpen}
        className={cn(
          "fixed right-0 top-20 z-40 hidden min-h-11 items-center gap-1.5 border-2 border-r-0 border-border bg-background px-3 text-sm font-semibold shadow-hard hover:bg-tint",
          !isOpen && "md:flex",
        )}
      >
        <QuestionIcon className="size-4 shrink-0" aria-hidden /> Form help
      </button>

      <div
        className={cn(
          "fixed inset-x-0 bottom-0 top-16 z-40 m-0 border-border bg-background pr-[env(safe-area-inset-right,0px)] md:left-auto md:w-96 md:border-l-2 md:shadow-hard-lg",
          "overflow-y-auto overscroll-contain",
          "transition-transform duration-200 ease-out motion-reduce:transition-none",
          isOpen ? "translate-x-0" : "translate-x-full",
        )}
        role="complementary"
        aria-label="Help with this form"
        inert={!isOpen}
        // It scrolls, and most of it holds nothing focusable: a keyboard reaches it to scroll (WCAG 2.1.1).
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b-2 border-border bg-background py-2 pl-5 pr-3">
          <h2 className="font-heading text-base font-bold">Help with this form</h2>
          <Button ref={closer} type="button" variant="ghost" className="min-h-11" onClick={close}>
            <XIcon aria-hidden /> Close
          </Button>
        </div>

        {/* Content */}
        <div className="p-5 pb-24 space-y-6 text-sm">
          {/* Overview */}
          <section>
            <SectionHeading>How this form works</SectionHeading>
            <p className="text-muted-foreground">
              {perm
                ? "This form tracks dates through the four stages of the PERM labor certification process. Fill in dates as you get them and leave the rest for later."
                : "Fill in what you have and leave the rest for later. The steps at the top are this case's own."}
            </p>
            <ul className="mt-2 space-y-1 text-muted-foreground list-disc pl-4">
              {perm ? (
                <>
                  <li>Each section opens once you enter the dates needed first</li>{" "}
                  <li>Some dates fill themselves in (marked with an &ldquo;auto&rdquo; badge)</li>
                </>
              ) : null}{" "}
              <li>Save anytime and come back later</li>{" "}
              <li>A green checkmark appears when a section is complete</li>
            </ul>
          </section>

          {perm ? (
          <>
          {/* PWD Section */}
          <section>
            <SectionHeading>1. PWD (Prevailing Wage)</SectionHeading>
            <p className="text-muted-foreground mb-2">
              The prevailing wage determination sets the minimum salary and is the foundation for everything else.
            </p>
            <FieldList items={[
              { field: "Filing date", desc: "When you submitted the PWD request to DOL" },
              { field: "Determination date", desc: "When DOL issued the determination. Entering this opens the Recruitment section." },
              { field: "Expiration date", desc: "Fills itself in from the determination date: 90 days later, or the next June 30. Recruitment has to begin, or the application be filed, by this date." },
              { field: "Wage amount and level", desc: "The prevailing wage and the wage level (I to IV), from the determination" },
            ]} />
            <Example>Enter the determination date first. That date fills in the expiration and opens Recruitment.</Example>
          </section>

          {/* Recruitment Section */}
          <section>
            <SectionHeading>2. Recruitment</SectionHeading>
            <p className="text-muted-foreground mb-2">
              All PERM cases require three basic recruitment steps. Professional occupations (a bachelor&rsquo;s degree or higher) require three more.
            </p>{" "}
            <h4 className="font-bold text-sm mt-3 mb-1">Basic requirements</h4>
            <FieldList items={[
              { field: "Job order", desc: "Enter the start date and the end fills in: the 30th day, counting the start date (20 CFR § 656.17(e)(1)(i)(A))" },
              { field: "Sunday ads", desc: "Two newspaper ads on different Sundays, at least 7 days apart. In a rural area with no Sunday newspaper, the edition with the widest circulation may be used instead. A professional occupation that needs experience and an advanced degree may use one professional journal ad in place of one of them, when a journal would normally advertise such a job" },
              { field: "Notice of filing", desc: "Enter the start date and the end fills in: 10 business days, skipping federal holidays" },
            ]} />
            <h4 className="font-bold text-sm mt-3 mb-1">Professional occupations</h4>{" "}
            <p className="text-muted-foreground">
              Check &ldquo;Professional occupation&rdquo; if the job requires a bachelor&rsquo;s degree or higher. You then add 3 more recruitment methods from the rule&rsquo;s ten (campus placement, job fairs, trade publications, the employer&rsquo;s website and others; radio and TV ads count as one).
            </p>
            <Example>Each method needs dates to count. The section stays incomplete until three have valid dates.</Example>
          </section>

          {/* ETA 9089 Section */}
          <section>
            <SectionHeading>3. ETA 9089 (PERM Application)</SectionHeading>
            <p className="text-muted-foreground mb-2">
              The PERM application itself. This section opens once recruitment is complete and the 30-day wait afterwards is over.
            </p>
            <FieldList items={[
              { field: "Filing date", desc: "When the ETA 9089 was filed with DOL" },
              { field: "Case number", desc: "The DOL case number (like G-100-26045-123456)" },
              { field: "Certification date", desc: "When DOL certified the application. Fills in the expiration (certification + 179 days, the date DOL prints) and opens I-140." },
              { field: "Audit", desc: "If DOL audits the case, enter the audit received and submitted dates" },
            ]} />
            <h4 className="font-bold text-sm mt-3 mb-1">RFI (Request for Information)</h4>{" "}
            <p className="text-muted-foreground">
              If DOL asks for more information, enter the received date and the due date fills in as 30 days later. If DOL&apos;s letter prints another day, type that one. DOL denies a case that misses the due date.
            </p>
          </section>

          </>
          ) : null}

          {/* I-140 Section */}
          {perm || road === "petition" ? (
          <section>
            <SectionHeading><KeepWhole>{perm ? "4. I-140 (Immigrant Petition)" : "I-140 (Immigrant Petition)"}</KeepWhole></SectionHeading>
            <p className="text-muted-foreground mb-2">
              {perm
                ? "The immigrant petition, filed with USCIS on or before the ETA 9089 expiration date (certification + 179 days, the date DOL prints)."
                : "The immigrant petition, filed with USCIS. This category needs no labor certification first."}
            </p>
            <FieldList items={[
              { field: "Filing date", desc: "When the I-140 was filed with USCIS" },
              { field: "Receipt number", desc: "The USCIS receipt number (like EAC-12-345-67890)" },
              { field: "Approval or denial date", desc: "The day USCIS decided. Entering that day marks the section done." },
            ]} />
            <h4 className="font-bold text-sm mt-3 mb-1">RFE (Request for Evidence)</h4>{" "}
            <p className="text-muted-foreground">
              If USCIS asks for evidence, enter the day the request arrived and the due date printed on the letter. USCIS sets that day case by case, usually up to about 87 days, so you type that day yourself.
            </p>
          </section>
          ) : null}

          {/* Validation */}
          <section>
            <SectionHeading>Warnings and errors</SectionHeading>
            <ul className="space-y-1.5 text-muted-foreground list-disc pl-4">
              <li><strong className="text-foreground">Red asterisks (*)</strong>: required before you can save.</li>{" "}
              <li><strong className="text-data-warn-ink">Orange warnings</strong>: something to check. You can still save.</li>{" "}
              <li><strong className="text-foreground">Greyed-out dates</strong>: days that can&rsquo;t be right, like a certification before the filing.</li>{" "}
              <li><strong className="text-foreground">The stage</strong>: the status follows your dates. Switch that off in Basic information to set the status yourself.</li>
            </ul>
          </section>

          {perm ? (
          <>
          {/* Dates that fill themselves in */}
          <section>
            <SectionHeading>Dates that fill themselves in</SectionHeading>
            <p className="text-muted-foreground mb-2">
              A field with an &ldquo;auto&rdquo; badge fills in when you enter the starting date:
            </p>
            <ul className="space-y-1 text-muted-foreground list-disc pl-4">
              <li><strong className="text-foreground">PWD expiration</strong>: determined Apr 2 to Jun 30, 90 days later. Otherwise, the next June 30 (20 CFR 656.40(c))</li>{" "}
              <li><strong className="text-foreground">Job order end</strong>: the 30th day, counting the start date</li>{" "}
              <li><strong className="text-foreground">Notice of filing end</strong>: start date + 10 business days, skipping weekends and federal holidays</li>{" "}
              <li><strong className="text-foreground">ETA 9089 expiration</strong>: Certification date + 179 days (the date DOL prints)</li>{" "}
              <li><strong className="text-foreground">RFI due date</strong>: Received date + 30 days, until you type the day printed on DOL&apos;s letter</li>
            </ul>
            <Example>Type over any of these dates if yours is different.</Example>
          </section>

          {/* Tips */}
          <section>
            <SectionHeading>Tips</SectionHeading>
            <ul className="space-y-1.5 text-muted-foreground list-disc pl-4">
              <li>Enter the PWD determination date first, because everything else depends on that date</li>{" "}
              <li>We count the 30-day wait between recruitment and filing the ETA 9089 for you</li>{" "}
              <li>Filing window = 180 days from first recruitment activity. Recruitment has to begin before the PWD expires. After that, the expiry no longer limits the filing</li>{" "}
              <li>Use the progress bar at the top to see how far along the case is</li>{" "}
              <li>Click any section&rsquo;s heading to open or close the section, even before the earlier dates are in</li>
            </ul>
          </section>

          {/* Regulations */}
          <section>
            <SectionHeading>Key regulations</SectionHeading>
            <ul className="space-y-1 text-muted-foreground list-disc pl-4">
              <li><strong className="text-foreground">20 CFR § 656.17(e)(1)(i)(A)</strong>: Job order: 30 calendar days minimum</li>{" "}
              <li><strong className="text-foreground">20 CFR § 656.10(d)</strong>: Notice of filing: 10 business days</li>{" "}
              <li><strong className="text-foreground">20 CFR § 656.17(e)</strong>: the 30-day wait and the 180-day filing window</li>{" "}
              <li><strong className="text-foreground">20 CFR § 656.40</strong>: PWD validity: 90 days, or the next June 30, depending on the determination date. Recruitment has to begin inside that period</li>
            </ul>
          </section>
          </>
          ) : null}
        </div>
      </div>
    </>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="font-bold text-sm mb-1.5 text-foreground border-b border-border pb-1">
      {children}
    </h3>
  );
}

function FieldList({ items }: { items: { field: string; desc: string }[] }) {
  return (
    <dl className="space-y-1.5">
      {items.map((item) => (
        <div key={item.field}>
          <dt className="font-semibold text-foreground">{item.field}</dt>{" "}
          <dd className="text-muted-foreground">{item.desc}</dd>
        </div>
      ))}
    </dl>
  );
}

function Example({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-2 bg-tint px-3 py-2 text-sm text-muted-foreground border-2 border-border">
      <span className="font-bold text-foreground">Tip: </span>
      {children}
    </div>
  );
}
