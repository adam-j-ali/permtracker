import { CaseListCheck } from "./CaseListCheck";
import { HOME_WIDTH } from "./homeWidth";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The attorney page's first thing to try: the firm's own list, checked with no account (CaseListCheck). */
export function CaseListCheckBand() {
  return (
    <section id="check-your-list" aria-labelledby="check-your-list-heading" className="scroll-mt-20 border-b-3 border-border bg-background">
      <div className={`mx-auto grid ${HOME_WIDTH} grid-cols-1 gap-6 px-4 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12 [&>*]:min-w-0`}>
        <div>
          <h2 id="check-your-list-heading" className={SECTION_TITLE}>
            Check your PERM case list
          </h2>{" "}
          <p className="mt-2 max-w-xl text-base text-soft">
            Already keep your cases in a spreadsheet? See each case&apos;s next deadline, and any date that breaks a PERM
            rule. No account needed.
          </p>{" "}
          <p className="mt-3 text-sm text-soft">
            Starting fresh?{" "}
            <a href="/templates/perm-case-import-template.csv" download className="link">
              Download a blank case list
            </a>
            .
          </p>
        </div>{" "}
        <CaseListCheck />
      </div>
    </section>
  );
}
