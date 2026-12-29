import { OfficeByZip } from "@/components/uscis/OfficeByZip";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The ZIP code box under its question, on the pages whose readers need their office's name. */
export function ZipSection() {
  return (
    <section id="by-zip" className="mt-8 scroll-mt-24">
      <h2 className={SECTION_TITLE}>
        <KeepWhole>Find your USCIS field office by ZIP code</KeepWhole>
      </h2>{" "}
      <OfficeByZip className="mt-3" />
    </section>
  );
}
