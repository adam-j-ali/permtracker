import { IntentLink } from "@/components/ui/intent-link";

import { FinePrint } from "@/components/data/FinePrint";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { formatAsOf } from "@/lib/dolFormat";
import { editionNow, formAnchor, type EditionsDoc } from "@/lib/formEditions";
import { feeWords, formFacts, type FeeFacts } from "@/lib/uscisFormFacts";

/**
 * A form page's filing facts in one row, under its answer: the fee in USCIS's fee schedule, the edition USCIS prints,
 * where to file and USCIS's own page for the form. Every value is read from USCIS's pages and carries the day it was
 * read (src/lib/uscisFormFacts.ts); a value never confirmed there isn't drawn. The edition follows USCIS's list of form
 * updates, read daily (`editions`), with what a filer has to know about older ones on `today`, the Eastern day. Links
 * only: no address is copied and no form is kept here.
 */
export function FormFacts({
  form,
  editions,
  today,
  fee: feeOverride,
}: {
  form: string;
  editions: EditionsDoc | null;
  today: string;
  /** A category's own fee entry, where the form's usual fee is another category's (an L petition isn't the H-1B's). */
  fee?: FeeFacts;
}) {
  const facts = formFacts(form);
  if (!facts) return null;
  const f = feeOverride ? { ...facts, fee: feeOverride } : facts;
  const edition = editionNow(form, f.edition, editions, today);
  const read = [f.edition?.read, f.fee?.read, f.whereToFile?.read, f.page.read].filter((d): d is string => !!d).sort();
  const newest = read[read.length - 1] ?? null;
  const again = edition && newest && edition.read > newest ? edition.read : null;
  // Five cells don't fill four columns: three then two on a wide screen, the last one full width on a tablet.
  const five = [f.fee, f.edition, f.whereToFile, f.checklist].every(Boolean);
  const cell = (wide = "lg:col-span-2") => `bg-tint px-4 py-3${five ? ` ${wide}` : ""}`;
  return (
    <section aria-labelledby="form-facts-h" className="mt-8">
      <h3 id="form-facts-h" className="font-heading text-xl font-bold">
        <KeepWhole>{`Filing the ${form}`}</KeepWhole>
      </h3>{" "}
      <dl className={`mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 ${five ? "lg:grid-cols-6" : "lg:grid-cols-4"} [&>*]:min-w-0`}>
        {f.fee ? (
          <div className={cell()}>
            <dt className="text-sm font-bold text-muted-foreground">Filing fee{" "}</dt>{" "}
            {f.fee.lines.map((l) => (
              <dd key={l.what ?? "general"} className="mt-1 text-base leading-snug">
                {l.what ? <span className="block text-sm text-muted-foreground">{keepWhole(l.what)}{" "}</span> : null}
                <span className="font-heading font-bold tabular-nums">{feeWords(l)}</span>{" "}
              </dd>
            ))}{" "}
            {f.fee.plus ? <dd className="mt-1 text-sm leading-snug text-muted-foreground">{keepWhole(f.fee.plus)}{" "}</dd> : null}{" "}
            <dd>
              <NewTabLink href={f.fee.source} inline className="inline-block min-h-11 py-2.5 text-base">
                <KeepWhole>{`Every ${form} fee, in USCIS's schedule`}</KeepWhole>
              </NewTabLink>
            </dd>{" "}
            <dd>
              <IntentLink href="/uscis-filing-fees" className="link inline-flex min-h-11 items-center text-base">
                Every form&apos;s fee, side by side
              </IntentLink>
            </dd>
          </div>
        ) : null}{" "}
        {edition ? (
          <div className={cell()}>
            <dt className="text-sm font-bold text-muted-foreground">Edition date{" "}</dt>{" "}
            {edition.printed ? <dd className="mt-1 font-mono text-xl font-bold tabular-nums">{edition.printed}{" "}</dd> : null}{" "}
            {edition.line ? <dd className="mt-1 text-base leading-snug">{edition.line}{" "}</dd> : null}{" "}
            <dd className="mt-1 text-sm leading-snug text-muted-foreground">
              {edition.note ?? "As printed at the foot of each page of the form and its instructions."}
            </dd>{" "}
            <dd>
              <IntentLink href={`/uscis-form-editions#${formAnchor(form)}`} className="link inline-flex min-h-11 items-center text-base">
                Is yours still accepted?
              </IntentLink>
            </dd>
          </div>
        ) : null}{" "}
        {f.whereToFile ? (
          <div className={cell()}>
            <dt className="text-sm font-bold text-muted-foreground">Where to file{" "}</dt>{" "}
            <dd className="mt-1">
              <NewTabLink href={f.whereToFile.href} inline className="inline-block min-h-11 py-2.5 text-base font-bold">
                {keepWhole(f.whereToFile.label)}
              </NewTabLink>
            </dd>
          </div>
        ) : null}{" "}
        {f.checklist ? (
          <div className={cell("lg:col-span-3")}>
            <dt className="text-sm font-bold text-muted-foreground">What to send{" "}</dt>{" "}
            <dd className="mt-1">
              <NewTabLink href={f.checklist.href} inline className="inline-block min-h-11 py-2.5 text-base font-bold">
                <KeepWhole>{`USCIS's checklist for the ${form}${f.checklist.pdf ? " (PDF)" : ""}`}</KeepWhole>
              </NewTabLink>
            </dd>{" "}
            <dd className="text-sm leading-snug text-muted-foreground">Optional, and the form&apos;s instructions decide.</dd>
          </div>
        ) : null}{" "}
        <div className={cell("sm:col-span-2 lg:col-span-3")}>
          <dt className="text-sm font-bold text-muted-foreground">The form{" "}</dt>{" "}
          <dd className="mt-1">
            <NewTabLink href={f.page.href} inline className="inline-block min-h-11 py-2.5 text-base font-bold">
              <KeepWhole>{`USCIS's ${form} page`}</KeepWhole>
            </NewTabLink>
          </dd>{" "}
          <dd className="text-sm leading-snug text-muted-foreground">The form, its instructions and how to file online.</dd>
        </div>
      </dl>{" "}
      {f.change ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          {keepWhole(f.change.words)}{" "}
          <NewTabLink href={f.change.source} inline>{keepWhole(f.change.label)}</NewTabLink>
          {`, read ${formatAsOf(f.change.read)}.`}
        </p>
      ) : null}{" "}
      <FinePrint summary="Where these come from" className="mt-2">
        <p>
          {`Read on USCIS's own pages${newest ? ` on ${formatAsOf(newest)}` : ""}: the edition and where to file on its page for the form${
            f.fee ? `, and the fee in its fee schedule (Form G-1055), edition ${f.fee.edition}` : ""
          }.${again ? ` The edition was checked against USCIS's list of form updates on ${formatAsOf(again)}.` : ""} USCIS can change any of them, so check its page before you file.`}
        </p>
      </FinePrint>
    </section>
  );
}
