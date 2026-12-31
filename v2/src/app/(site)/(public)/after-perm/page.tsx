import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import {
  ArrowRightIcon,
  CalculatorIcon,
  ClockCountdownIcon,
  ListMagnifyingGlassIcon,
  SquaresFourIcon,
  TagIcon,
} from "@phosphor-icons/react/ssr";

import { PhonePart } from "@/components/ui/phone-part";
import { AfterPermRoad } from "@/components/home/AfterPermRoad";
import { readTrend } from "@/lib/figureTrend";
import { FormPicture, type FormPictureKey } from "@/components/board/step/FormPicture";
import { loadBandCards } from "@/components/home/EverythingBand";
import { RoadBoard } from "@/components/home/RoadBoard";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { AFTER_PERM_STEPS, UPDATE_PAGES, pageLine, stepPages, type AfterPermStep } from "@/lib/afterPerm";
import { trackerHref } from "@/lib/uscisFormFaces";
import { SITE_URL } from "@/lib/constants/site";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * USCIS and visas (named After PERM until Dec 2 2026): the hub for the steps past PERM (U1, Dec 1 2026). Two thirds of the questions people ask each other are
 * about these steps while they were 7% of the site's views, spread over four menu groups with nothing in the header.
 *
 * It opens on the question asked most at these steps, "what does my update mean" (a receipt's status, a silent update
 * or a code like FTA0, the cases filed near a receipt), then the road picture, then each step with its pages. Every page here comes from the site map (lib/afterPerm.ts reads its groups), so a page added to a step joins
 * it by itself. Static: no figure on it moves.
 */

const TITLE = "USCIS and Visas After PERM: Receipts, I-485";
const DESCRIPTION =
  "What a USCIS update means, from silent updates to receipt blocks, and every step after PERM: the I-140, the visa bulletin, the I-485 and the consulate.";
const PATH = "/after-perm";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "after-perm",
);

/** The stops of the road this page covers, in road order. */
const STOPS = ["i140", "bulletin", "i485", "consular", "uscis-day"] as const;

/** Each "what does my update mean" page's mark: ink, and the timing one in the blue of information. */
const UPDATE_ICON: Record<string, { Icon: typeof TagIcon; tile: string }> = {
  "/uscis-account-reader": { Icon: ListMagnifyingGlassIcon, tile: "bg-foreground text-background" },
  "/uscis-receipt-blocks": { Icon: SquaresFourIcon, tile: "bg-foreground text-background" },
  "/uscis-case-statuses": { Icon: TagIcon, tile: "bg-foreground text-background" },
  "/green-card-timelines": { Icon: ClockCountdownIcon, tile: "bg-data-info text-white" },
};

/** The agency's own paperwork for a step, where it has one. */
const STEP_FORM: Partial<Record<string, FormPictureKey>> = { i140: "I-140", i485: "I-485", "green-card": "card" };

export const revalidate = 86400;

export default async function AfterPermPage() {
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList" as const,
    name: "The steps after PERM",
    numberOfItems: AFTER_PERM_STEPS.length,
    itemListElement: AFTER_PERM_STEPS.map((s, i) => ({
      "@type": "ListItem" as const,
      position: i + 1,
      url: `${SITE_URL}${PATH}#${s.id}`,
      name: s.name,
    })),
  };
  const cards = await loadBandCards(STOPS, "after-perm.stops");
  // The next step's time leads the page, so the board under it holds the steps after that one.
  const next = cards.find((c) => c.key === "i140")?.h;
  const later = cards.filter((c) => c.key !== "i140");
  const moved = next?.trend ? readTrend(next.trend) : null;
  const fork = AFTER_PERM_STEPS.filter((s) => s.id === "i485" || s.id === "consulate");
  const before = AFTER_PERM_STEPS.filter((s) => s.n < 6);
  const after = AFTER_PERM_STEPS.filter((s) => s.n > 6);

  return (
    <div className="pb-16 sm:pb-24">
      <JsonLdScript schema={itemList} />
      <div className="mx-auto w-full max-w-7xl px-4 pt-10 sm:px-6 sm:pt-12">
        <header>
          <PagePicture name="after" />{" "}
          <h1 id="after-perm-h" className={`max-w-3xl ${PAGE_TITLE}`}>
            USCIS and visas: what your receipt says, and what comes next
          </h1>{" "}
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            PERM is certified. Here&apos;s what a USCIS update means, and the steps left: the{" "}
            <KeepWhole>I-140</KeepWhole>, the visa bulletin, then the <KeepWhole>I-485</KeepWhole> or a consulate.
          </p>
        </header>{" "}
        {/* The answer and its one picture: what's next, how long it takes now, and the road left. */}
        <section aria-labelledby="next-h" className="object mt-6 p-4 sm:p-6" data-answer="">
          <h2 id="next-h" className="text-base font-semibold text-soft">
            Next: your employer files the <KeepWhole>I-140</KeepWhole>
          </h2>{" "}
          {next ? (
            <>
              <p className="mt-1 font-heading text-5xl font-bold leading-none sm:text-6xl">{next.value}</p>{" "}
              <p className="mt-2 max-w-2xl text-lg leading-snug">
                <KeepWhole>{next.note ?? next.label}</KeepWhole>
              </p>{" "}
              {moved ? <p className="mt-1 text-base font-semibold">{moved.text}</p> : null}{" "}
              <IntentLink href={next.href} className="link inline-flex min-h-11 items-center font-bold">
                <KeepWhole>Each kind of I-140, and how it moved</KeepWhole>
              </IntentLink>
            </>
          ) : null}{" "}
          <div className="mt-4">
            <AfterPermRoad />
          </div>
        </section>{" "}
        {/* The one next step: what people come here with is a USCIS update. */}
        <div className="object mt-4 max-w-2xl bg-card p-5 sm:p-6">
          <h2 className={CARD_TITLE}>Check a USCIS receipt</h2>{" "}
          <p className="mt-2 text-base leading-relaxed">
            The last status our sample saw for it, how the cases filed near it are moving, and an email when it
            changes.
          </p>{" "}
          <UscisReceiptForm className="mt-4" />
        </div>
      </div>{" "}
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
        <section aria-labelledby="update" className="mt-12 scroll-mt-24">
          <h2 id="update" className={SECTION_TITLE}>
            What does my update mean?
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
            A new status, a silent update in your account, or the cases around yours moving.
          </p>{" "}
          <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
            {UPDATE_PAGES.map((p) => {
              const mark = UPDATE_ICON[p.href] ?? { Icon: TagIcon, tile: "bg-foreground text-background" };
              return (
                <li key={p.href}>
                  <IntentLink
                    href={p.href}
                    className="group flex h-full items-start gap-3 border-2 border-foreground bg-card p-4 shadow-hard-sm hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className={`flex size-11 shrink-0 items-center justify-center border-2 border-foreground ${mark.tile}`}>
                      <mark.Icon aria-hidden="true" weight="bold" className="size-6" />
                    </span>{" "}
                    <span className="min-w-0 flex-1">
                      <span className="block font-heading text-base font-bold leading-snug group-hover:underline">{p.title}</span>{" "}
                      <span className="mt-1 block text-base leading-snug text-soft">{keepWhole(p.line)}</span>
                    </span>
                  </IntentLink>{" "}
                </li>
              );
            })}
          </ul>
        </section>{" "}
        {later.length > 0 ? (
          <section aria-labelledby="road-h" className="mt-16 scroll-mt-24">
            <h2 id="road-h" className={SECTION_TITLE}>
              The road after PERM, step by step
            </h2>{" "}
            <p className="mt-2 max-w-2xl text-base text-soft">
              Each step with the answer to its biggest question, from the agencies&apos; own figures. Tap one for the rest.
            </p>{" "}
            <RoadBoard cards={later} className="mt-6" />
          </section>
        ) : null}{" "}
        <div className="mt-12">
          {before.map((step, i) => (
            <PhonePart key={step.id} title={`Step ${step.n}: ${step.name}`} line={step.short} shutOn="both" row={i > 0}>
              <StepBand step={step} />
            </PhonePart>
          ))}{" "}
          {/* The fork: one of two ways to the card, side by side. */}
          <PhonePart title="Step 6: one of two ways to the card" line="The I-485 inside the US, or a consulate abroad." shutOn="both" row>
            <h2 className="sr-only">One of two ways to the card</h2>{" "}
            <div className="mt-4 grid grid-cols-1 items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
              {fork.map((step) => (
                <ForkSide key={step.id} step={step} />
              ))}
            </div>
          </PhonePart>{" "}
          {after.map((step) => (
            <PhonePart key={step.id} title={`Step ${step.n}: ${step.name}`} line={step.short} shutOn="both" row>
              <StepBand step={step} />
            </PhonePart>
          ))}
        </div>{" "}
        {/* The shared end of a data page: an email or a free account. */}
        <StageClosingBox stage="i140" source="data-page-end" className="mt-16 max-w-5xl" />
      </div>
    </div>
  );
}

/** The form's own case status tracker, under its picture. */
function TrackerLink({ form }: { form: string }) {
  const href = trackerHref(form);
  return href ? (
    <p className="mt-3">
      <IntentLink href={href} className="link inline-flex min-h-11 items-center text-base font-bold">
        <KeepWhole>{`${form} case status`}</KeepWhole>
      </IntentLink>
    </p>
  ) : null;
}

/** A step's pages as cards, data pages first, calculators marked. */
function PageCards({ step, cols = "sm:grid-cols-2" }: { step: AfterPermStep; cols?: string }) {
  const pages = stepPages(step.group);
  return (
    <ul className={`grid grid-cols-1 content-start gap-3 ${cols} [&>*]:min-w-0`}>
      {pages.map((p) => {
        const line = pageLine(p);
        return (
          <li key={p.href}>
            <IntentLink
              href={p.href}
              className="group flex h-full items-start gap-3 border-2 border-border bg-card p-4 hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-heading text-base font-bold leading-snug group-hover:underline">
                  {p.tool ? <CalculatorIcon aria-hidden="true" weight="duotone" className="size-5 shrink-0 text-primary-text" /> : null}
                  <KeepWhole>{p.name}</KeepWhole>
                  {p.tool ? <span className="sr-only"> (calculator)</span> : null}
                </span>{" "}
                {line ? <span className="mt-1 block text-base leading-snug text-soft">{keepWhole(line)}</span> : null}
              </span>{" "}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
            </IntentLink>{" "}
          </li>
        );
      })}
    </ul>
  );
}

/** One step: what happens, the agency's own form where it has one, and its pages. */
function StepBand({ step }: { step: AfterPermStep }) {
  const form = STEP_FORM[step.id];
  return (
    <section id={step.id} aria-labelledby={`${step.id}-h`} className="mt-4 scroll-mt-24">
      <h2 id={`${step.id}-h`} className="sr-only">
        <KeepWhole>{step.name}</KeepWhole>
      </h2>{" "}
      <div className="grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] [&>*]:min-w-0">
        <div>
          <p className="max-w-md text-lg leading-relaxed">{keepWhole(step.lede)}</p>{" "}
          {form ? (
            <div className="mt-6">
              <FormPicture form={form} title={form === "card" ? "The card itself" : `The ${form} form`} />{" "}
              <TrackerLink form={form} />
            </div>
          ) : null}
        </div>{" "}
        <PageCards step={step} />
      </div>
    </section>
  );
}

/** One side of the fork: where it happens, what happens, its form, its pages. */
function ForkSide({ step }: { step: AfterPermStep }) {
  const form = STEP_FORM[step.id];
  return (
    <section id={step.id} aria-labelledby={`${step.id}-h`} className="scroll-mt-24 border-2 border-foreground bg-card p-5 shadow-hard-sm sm:p-6">
      {step.where ? (
        <p className="inline-block border-2 border-foreground bg-tint px-2 py-0.5 text-sm font-semibold">{step.where}</p>
      ) : null}{" "}
      <h3 id={`${step.id}-h`} className="mt-3 font-heading text-2xl font-bold">
        <KeepWhole>{step.name}</KeepWhole>
      </h3>{" "}
      <p className="mt-2 text-base leading-relaxed">{keepWhole(step.lede)}</p>{" "}
      {form ? (
        <div className="mt-5">
          <FormPicture form={form} title={`The ${form} form`} />{" "}
          <TrackerLink form={form} />
        </div>
      ) : null}{" "}
      <div className="mt-6">
        <PageCards step={step} cols="sm:grid-cols-1" />
      </div>
    </section>
  );
}
