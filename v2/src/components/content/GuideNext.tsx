import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole } from "@/components/ui/keep-whole";

/** The one guide that explains a data page, after its figures. */
export function GuideNext({ slug, children }: { slug: string; children: string }) {
  return (
    <p className="mt-8">
      <IntentLink href={`/guides/${slug}`} className="link inline-flex min-h-11 items-center text-base font-semibold">
        <KeepWhole>{children}</KeepWhole>
      </IntentLink>
    </p>
  );
}
