/**
 * How USCIS has been deciding one form: its newest quarterly line, where it prints the form as one line, and our
 * sample's share asked for evidence.
 */
import type { SampleRfeDoc } from "@/lib/rfeSample";

export interface FormFacts {
  quarter: { fy: number; quarter: number; approved: number; denied: number } | null;
  /** The share is in percent, over the cases first read while still open. */
  evidence: { share: number; cases: number } | null;
}

export function formFactsOf(
  form: string,
  quarterly: { fy: number; quarter: number; forms: readonly { form: string; approved: number | null; denied: number | null }[] } | null,
  rfe: SampleRfeDoc | null,
): FormFacts {
  const lines = quarterly?.forms.filter((r) => r.form === form) ?? [];
  const only = lines.length === 1 ? lines[0]! : null;
  const evidence = rfe?.forms.find((r) => r.form === form);
  return {
    quarter: quarterly && only && only.approved !== null && only.denied !== null ? { fy: quarterly.fy, quarter: quarterly.quarter, approved: only.approved, denied: only.denied } : null,
    evidence: evidence ? { share: evidence.share, cases: evidence.cases } : null,
  };
}
