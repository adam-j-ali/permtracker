import { WorkVisasPick } from "@/components/consular/WorkVisasPick";
import { postNiv, PICKABLE_MONTHS } from "@/lib/db/nivIssuances";
import { PhonePart } from "@/components/ui/phone-part";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";

export { WorkVisasView } from "@/components/consular/WorkVisasView";

/**
 * A consulate's nonimmigrant visas, work visas first (State's monthly issuances by post,
 * scripts/ingest_niv_issuances.py): the newest month's H-1B and L-1 and every work visa, those
 * two month by month, then every class the post issued in the months shown (12 until a reader
 * picks others). K-1 fiancé(e) visas are a row of that table: State's scheduling table above
 * lists immigrant visas only.
 *
 * Its own file, so the consulate page carries it as one line.
 */
export async function WorkVisasAtPost({
  postKey,
  name,
  className,
  foldOnPhone = false,
}: {
  postKey: string;
  name: string;
  className?: string;
  /** On a phone one handle opens it: for a page whose answer is something else. */
  foldOnPhone?: boolean;
}) {
  const data = await postNiv(postKey, PICKABLE_MONTHS);
  if (!data) return null;
  const view = (
    <SearchParamsBoundary>
      <WorkVisasPick data={data} name={name} className={className} />
    </SearchParamsBoundary>
  );
  return foldOnPhone ? (
    <PhonePart title="Work visas issued here, H-1B and L-1 first" className="max-sm:mt-3 max-sm:border-t-0">
      {view}
    </PhonePart>
  ) : (
    view
  );
}
