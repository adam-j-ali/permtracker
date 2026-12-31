/**
 * "What does my CEAC status mean, and what do I do?" State's visa status page gives one or two words for a case. This page
 * turns each into plain words and a next step (convex/lib/visaStatus.ts, from State's own embassies), then shows the road,
 * how often a refusal is overcome, and the waits people report. How long a 221(g) lasts has its own page.
 *
 * Expired by /api/revalidate-consular, with State's refusal tables.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowSquareOutIcon, HashIcon, IdentificationBadgeIcon, IdentificationCardIcon, ImageIcon, MapPinIcon } from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

import { StepBothSources } from "@/components/community/StepBothSources";
import { NvcNow } from "@/components/consular/NvcNow";
import { VisaStatusPath } from "@/components/consular/VisaStatusPath";
import { VisaStatusPicker } from "@/components/consular/VisaStatusPicker";
import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageSection } from "@/components/data/PageSection";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { refusalsByCode } from "@/lib/db/visaRefusals";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { STATE_STATUS_URL } from "@/lib/uscis/receipt";
import { fyLabel, MISSING_DOCUMENTS, series } from "@/lib/visaRefusals";
import { VISA_STATUSES, type VisaStatus } from "@convex/lib/visaStatus";

export const revalidate = 86400;

const PATH = "/ceac-visa-status";
const TITLE = "CEAC Visa Status: What Each One Means";
const DESCRIPTION =
  "Refused, Ready, Administrative Processing, Issued: what each CEAC status means for a green card or a work visa, and what to do next.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "ceac-visa-status");

/** The embassies' own lists of these statuses, and State's notice on why a held case reads Refused. */
const SOURCES = [
  { href: "https://jp.usembassy.gov/visas/immigrant-visas/ceac-status-check-iv-k/", label: "the embassy in Japan on green card and K visas" },
  { href: "https://jp.usembassy.gov/visas/nonimmigrant-visas/visa-status-check/", label: "on every other visa" },
  { href: "https://mx.usembassy.gov/visas/family-based-immigration/fb-apply-step4/", label: "the embassy in Mexico" },
];

function statusAnswer(s: VisaStatus): string {
  if (s.iv && s.niv && s.iv.meaning !== s.niv.meaning)
    return `For a green card or K visa: ${s.iv.meaning} ${s.iv.next} For any other visa: ${s.niv.meaning} ${s.niv.next}`;
  if (s.iv && s.niv && s.iv.next !== s.niv.next)
    return `${s.iv.meaning} For a green card or K visa: ${s.iv.next} For any other visa: ${s.niv.next}`;
  const w = (s.iv ?? s.niv)!;
  return `${w.meaning} ${w.next}`;
}

const QUESTIONS = [
  ...VISA_STATUSES.map((s) => ({ q: `What does "${s.label}" mean on CEAC?`, a: statusAnswer(s) })),
  {
    q: "Why does it say Refused when I was told administrative processing?",
    a: "Since March 2020, State's page shows Refused for a case held under section 221(g), where it used to show Administrative Processing. The case is the same: it's open, and it can still be approved.",
  },
  {
    q: "Can PERM Tracker check my CEAC status for me?",
    a: "No. State asks for your passport number and a code typed from a picture on every check, so the check is yours to make. This page tells you what the answer means.",
  },
];

const NEEDS: { icon: Icon; label: string; line: string }[] = [
  { icon: HashIcon, label: "Your case number", line: "For a green card or K visa, three letters and ten digits, like MTL1999626025. For any other visa, the DS-160 confirmation number, which starts with AA." },
  { icon: IdentificationCardIcon, label: "Your passport number", line: "The one on the form you submitted. Type NA if you sent the form before 2022." },
  { icon: IdentificationBadgeIcon, label: "Five letters of your last name", line: "The first five, as they are on the form." },
  { icon: MapPinIcon, label: "Where you interview", line: "Only for a work, student or visitor visa." },
  { icon: ImageIcon, label: "The code in the picture", line: "A new one on every check." },
];

export default async function CeacVisaStatusPage() {
  const year = series(await refusalsByCode([MISSING_DOCUMENTS]), MISSING_DOCUMENTS).at(-1) ?? null;
  const bars = year
    ? [
        { key: "iv", label: "Green card visas refused", value: year.ivFound, tone: "yellow" as const },
        { key: "iv-over", label: "Green card visa refusals overcome", value: year.ivOvercome, tone: "green" as const },
        { key: "niv", label: "Other visas refused", value: year.nivFound, tone: "yellow" as const },
        { key: "niv-over", label: "Other visa refusals overcome", value: year.nivOvercome, tone: "green" as const },
      ].flatMap((b) => (b.value === null ? [] : [{ ...b, value: b.value, text: formatInt(b.value) }]))
    : [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={getFAQPageSchema(QUESTIONS)} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="interview" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"CEAC visa status"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed">
          Pick what the State Department&apos;s page shows for your visa. You&apos;ll see what it means and what to do next.
        </p>
      </header>{" "}
      <div className="mt-6 sm:mt-8">
        <VisaStatusPicker />
      </div>

      <PageSection id="the-road" title="The usual order" lede="A held case shows Refused, and it can still end in Issued.">
        <VisaStatusPath />
      </PageSection>

      <NvcNow className="mt-14" />

      {year && bars.length === 4 ? (
        <PageSection id="refused" title="How often a refusal is cleared">
          <FigurePlate
            title={`Refusals for a missing document or a check, ${fyLabel(year.fy)}`}
            subject="Section 221(g), worldwide"
            caption="State counts a refusal as overcome in the year it's cleared, so some of these began in an earlier year."
            source={
              <>
                State Department, yearly count.{" "}
                <IntentLink href="/visa-refusals" className="link">
                  Every reason and year
                </IntentLink>
              </>
            }
          >
            <BarRows rows={bars} label={`221(g) refusals and refusals overcome in ${fyLabel(year.fy)}`} />
          </FigurePlate>{" "}
          <p className="mt-4">
            <Link href="/221g-administrative-processing" className={buttonVariants({ variant: "outline" })}>
              <KeepWhole>{"How long a 221(g) takes"}</KeepWhole>
            </Link>
          </p>
        </PageSection>
      ) : null}

      <StepBothSources groups={["consular"]} here={PATH} />

      <PageSection id="to-check" title="What State asks for when you check" foldOnPhone foldLine="Five things to have ready">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {NEEDS.map((n) => (
            <li key={n.label} className="flex gap-3 border-2 border-foreground bg-card p-4">
              <n.icon weight="fill" aria-hidden="true" className="size-8 shrink-0" />{" "}
              <span className="min-w-0">
                <span className="block text-base font-bold">{keepWhole(n.label)}{" "}</span>{" "}
                <span className="mt-1 block text-base leading-relaxed text-soft">{keepWhole(n.line)}</span>
              </span>
            </li>
          ))}
        </ul>{" "}
        <a href={STATE_STATUS_URL} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", className: "mt-5" })}>
          Check it on State&apos;s page <ArrowSquareOutIcon weight="bold" aria-hidden="true" className="size-4" />
        </a>
      </PageSection>

      <PageSection id="questions" title="Every status, in full">
        <FaqList items={QUESTIONS} openFirst={false} />
      </PageSection>

      <p className="mt-8 text-sm text-muted-foreground">
        Sources, read December 24, 2026:{" "}
        {SOURCES.map((s, i) => (
          <span key={s.href}>
            {i > 0 ? ", " : ""}
            <a href={s.href} className="link" target="_blank" rel="noopener noreferrer">
              {s.label} <ArrowSquareOutIcon aria-hidden="true" className="inline size-4" />
            </a>
          </span>
        ))}
        . State&apos;s page has also shown In Transit, which neither embassy defines.
      </p>
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/221g-administrative-processing", label: "221(g) administrative processing", note: "how long a held visa takes" },
          { href: "/consular-posts", label: "Every consulate", note: "how far each one has scheduled" },
          { href: "/visa-wait-times", label: "Visa interview waits", note: "the next appointment at each consulate" },
        ]}
      />
      <DataProvenance datasets={["visa-refusals"]} />
    </div>
  );
}
