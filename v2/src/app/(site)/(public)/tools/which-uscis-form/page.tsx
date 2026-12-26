import type { Metadata } from "next";

import { FormChooser, type FormInfo } from "@/components/tools/FormChooser";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { CaveatFold } from "@/components/ui/note";
import { PagePicture } from "@/components/ui/page-picture";
import { FEE_GROUPS } from "@/lib/filingFees";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { feeWords } from "@/lib/uscisFormFacts";

/** "Which USCIS form do I need": the rules are src/lib/formChooser.ts, the fees src/lib/filingFees.ts. */

const TITLE = "Which USCIS Form Do I Need";
const DESCRIPTION =
  "Up to four short questions to find the USCIS form for a green card, work permit, travel or citizenship, who files it and what it costs.";
const PATH = "/tools/which-uscis-form";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "which-uscis-form");

export const dynamic = "force-static";

const INFO: FormInfo = Object.fromEntries(
  FEE_GROUPS.flatMap((g) => g.rows)
    .filter((r) => r.href)
    .map((r) => [
      r.form,
      { href: r.href!, fee: [...r.lines.map((l) => (l.what ? `${l.what}: ${feeWords(l)}.` : `${feeWords(l)}.`)), ...(r.plus ? [r.plus] : [])] },
    ]),
);

export default function WhichUscisFormPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="signpost" />{" "}
        <h1 className={PAGE_TITLE}>Which USCIS form do I need?</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Up to four short questions, then the form, who files it and what it costs.
        </p>
      </header>

      <section className="mt-8" data-answer="">
        <FormChooser info={INFO} />
      </section>

      <CaveatFold title="What this can't tell you" className="mt-12">
        <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
          <li>Whether you qualify. A form being the right one doesn&apos;t mean USCIS will approve it.</li>{" "}
          <li>Every exception. The form&apos;s instructions have them, and an attorney can read yours.</li>
        </ul>
      </CaveatFold>

      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/uscis-filing-fees", label: "USCIS filing fees", note: "every form's fee in one table" },
          { href: "/tools/which-green-card", label: "Which green card fits", note: "which employment category your job points to" },
          { href: "/uscis-processing-times", label: "USCIS processing times", note: "how long each form takes" },
        ]}
      />
    </div>
  );
}
