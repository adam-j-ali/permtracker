/**
 * Where a person reads their own immigration court case: EOIR's page and its phone line, both by A-number, which this
 * site never asks for. EOIR says what the line gives (justice.gov/eoir/customer-service-initiatives, read Dec 22 2026).
 */
export function EoirCaseLookup({ className }: { className?: string }) {
  return (
    <p className={className}>
      Your own next hearing, judge and decision are on{" "}
      <a href="https://acis.eoir.justice.gov/en/" className="link" target="_blank" rel="noopener">
        the court&apos;s case information page
      </a>
      , or by phone at any hour on{" "}
      <a href="tel:+18008987180" className="link whitespace-nowrap">
        1-800-898-7180
      </a>
      . Have your <span className="whitespace-nowrap">A-number</span> ready.
    </p>
  );
}
