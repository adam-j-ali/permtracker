/**
 * Every form whose edition date USCIS has told us: the ones we read on their own pages (uscisFormFacts.ts) and the ones
 * its updates list names. One row each, for the edition dates page. A pure module.
 */
import { editionIso, editionState, type EditionsDoc, type EditionState } from "@/lib/formEditions";
import { FORM_PAGES } from "@/lib/uscisForms";
import { FORM_FACTS } from "@/lib/uscisFormFacts";

export interface FormEditionRow extends Omit<EditionState, "newer"> {
  form: string;
  name: string;
  /** This site's page for the form, where it has one. */
  href: string | null;
  /** USCIS's page: the form's own, else its entry on the updates list. */
  uscis: string;
  /** The day USCIS posted the form's newest change, when its updates list names the form. */
  changed: string | null;
}

/** "Update to Form I-912, Request for Fee Waiver. New Edition Dated 12/03/26" gives "Request for Fee Waiver". */
const nameFrom = (title: string) => {
  const rest = title.split(", ").slice(1).join(", ");
  return rest.split(". New Edition")[0]!.replace(/\.$/, "");
};

/** The newest change first; a form whose list entry we don't have goes last, newest edition first. */
const newestFirst = (a: FormEditionRow, b: FormEditionRow) =>
  (b.changed ?? "").localeCompare(a.changed ?? "") ||
  (b.printed ? editionIso(b.printed) : "").localeCompare(a.printed ? editionIso(a.printed) : "") ||
  a.form.localeCompare(b.form, "en-US", { numeric: true });

export function formEditionRows(doc: EditionsDoc | null): FormEditionRow[] {
  const forms = new Set([...Object.keys(FORM_FACTS).filter((f) => FORM_FACTS[f]!.edition), ...Object.keys(doc?.forms ?? {})]);
  return [...forms].map((form) => {
    const facts = FORM_FACTS[form];
    const entry = doc?.forms[form];
    const page = FORM_PAGES.find((p) => p.form === form);
    const { newer: _, ...state } = editionState(form, facts?.edition, doc)!;
    return {
      ...state,
      form,
      name: page?.name ?? nameFrom(entry?.title ?? ""),
      href: page ? `/uscis-processing-times/${page.slug}` : null,
      uscis: facts?.page.href ?? entry!.href,
      changed: entry?.day ?? null,
    };
  }).sort(newestFirst);
}
