import { getSamplePremium } from "@/lib/db/uscisSample";
import { softFail } from "@/lib/softRead";
import type { PremiumClocksDoc } from "@/lib/premiumSample";
import { isPremiumForm } from "@convex/lib/perm";
import { PremiumSampleView } from "./PremiumSampleView";

/**
 * "Premium processing, in our sample": how long a premium case usually takes to be decided, how often USCIS meets
 * the clock (an approval apart from a request for evidence) and how often it misses, then the clocks by form and DHS's
 * own count of refunds (PremiumSampleView draws it). On each form page USCIS offers premium on (I-129, I-140, I-539,
 * I-765) and the premium clock tool. The figures are the nightly history load's (scripts/lib_premium_clock.py,
 * perm_docs 'uscis_sample_premium'); nothing here reads a case.
 */
export async function PremiumSample({ form, className }: { form: string; className?: string }) {
  if (!isPremiumForm(form)) return null;
  const doc = await getSamplePremium().catch(softFail<PremiumClocksDoc | null>("PremiumSample.getSamplePremium", null));
  if (!doc) return null;
  return <PremiumSampleView doc={doc} form={form} className={className} />;
}
