/**
 * The premium figures where machines look for them: a form page's Dataset node and llms.txt's figures. Both say the
 * lead's three figures in the words premiumLeadSentences gives the page, with the window the night measured them
 * over, so a figure an engine quotes carries its dates. Nothing is said where the sample supports nothing.
 */
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { formatAsOf } from "@/lib/dolFormat";
import { premiumFigures, premiumLead, premiumLeadSentences, type PremiumClocksDoc } from "@/lib/premiumSample";
import { FORM_PAGES } from "@/lib/uscisForms";
import { PREMIUM_FORMS, type PremiumForm } from "@convex/lib/perm";

/** "premium clocks begun from November 25 to December 21, 2026". */
function windowWords(doc: PremiumClocksDoc): string {
  return `premium clocks begun from ${formatAsOf(doc.window_from) ?? doc.window_from} to ${formatAsOf(doc.as_of) ?? doc.as_of}`;
}

/** A form's lead sentences, or none. */
export function premiumSentences(doc: PremiumClocksDoc, form: PremiumForm): string[] {
  const lead = premiumLead(premiumFigures(doc, form), doc.floor);
  return lead ? premiumLeadSentences(lead) : [];
}

/** The Dataset node for a form page's premium section, or null when the sample supports no figure for the form. */
export function premiumDatasetSchema(baseUrl: string, doc: PremiumClocksDoc, form: PremiumForm, path: string) {
  const sentences = premiumSentences(doc, form);
  if (sentences.length === 0) return null;
  return datasetSchemaFor(baseUrl, ["uscis-sample"], {
    name: `Premium processing for the ${form}, in our USCIS case status sample`,
    description: `From PERM Tracker's sample of USCIS's Case Status page, ${windowWords(doc)}. ${sentences.join(" ")}`,
    url: `${baseUrl}${path}#premium-sample`,
    dateModified: doc.as_of,
    temporalCoverage: `${doc.window_from}/${doc.as_of}`,
    variableMeasured: [
      "Business days from the premium clock's start to an approval or denial",
      "Share of premium clocks USCIS acted on by the period's last day",
      "Share approved by the period's last day",
      "Share asked for evidence by the period's last day",
      "Share of premium clocks missed",
      "Business days past the clock's last day to a decision",
    ],
    keywords: ["premium processing", "I-907", form, "USCIS", "processing time", "refund"],
  });
}

/** llms.txt's premium figures: one line per form the sample supports, with its page. */
export function premiumLlmsLines(doc: PremiumClocksDoc, baseUrl: string): string[] {
  return PREMIUM_FORMS.flatMap((form) => {
    const sentences = premiumSentences(doc, form);
    if (sentences.length === 0) return [];
    const slug = FORM_PAGES.find((p) => p.form === form)?.slug;
    if (!slug) return [];
    const page = `${baseUrl}/uscis-processing-times/${slug}#premium-sample`;
    return [`- Premium ${form}s, from PERM Tracker's sample of USCIS's Case Status page (${windowWords(doc)}): ${sentences.join(" ")} (${page})`];
  });
}
