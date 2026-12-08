import type { Metadata } from "next";
import Link from "next/link";
import { CalculatorIcon } from "@phosphor-icons/react/ssr";

import { AfterPermRoad } from "@/components/afterPerm/AfterPermRoad";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { AFTER_PERM_STEPS, UPDATE_PAGES, pageLine, stepPages } from "@/lib/afterPerm";
import { SITE_URL } from "@/lib/constants/site";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";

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

export const dynamic = "force-static";

export default function AfterPermPage() {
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

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 sm:pb-24">
      <JsonLdScript schema={itemList} />
      <header className="pt-10 sm:pt-12">
        <h1 className="max-w-4xl font-heading text-4xl font-bold leading-tight sm:text-5xl">
          USCIS and visas: what your receipt says, and what comes next
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          PERM is certified. Here&apos;s what a USCIS update means, and the steps left: the{" "}
          <KeepWhole>I-140</KeepWhole>, the visa bulletin, then the <KeepWhole>I-485</KeepWhole> or a consulate.
        </p>
      </header>{" "}
      {/* The receipt first: what people come here with is a USCIS update (Dec 2 2026). The road follows it. */}
      <section aria-labelledby="update" className="mt-10 scroll-mt-24">
        <h2 id="update" className="font-heading text-2xl font-bold sm:text-3xl">
          What does my update mean?
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          A new status, a silent update in your account, or the cases around yours moving: start with your receipt.
        </p>{" "}
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] [&>*]:min-w-0">
          {/* The receipt check is the page's answer to "what does my update mean?": the first-screen check counts it. */}
          <div className="object p-5 sm:p-6" data-answer="">
            <h3 className="font-heading text-xl font-bold leading-tight">Check a USCIS receipt</h3>{" "}
            <p className="mt-2 text-base leading-relaxed">
              The last status our sample saw for it, how the cases filed near it are moving, and an email when it
              changes.
            </p>{" "}
            <UscisReceiptForm className="mt-4" />
          </div>{" "}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {UPDATE_PAGES.map((p) => (
              <li key={p.href}>
                <Link href={p.href} className="group flex h-full min-h-11 flex-col bg-tint p-4 hover:bg-muted">
                  <span className="font-heading text-lg font-bold leading-snug group-hover:underline">{p.title}</span>{" "}
                  <span className="mt-1 text-base leading-snug text-soft">{keepWhole(p.line)}</span>
                </Link>{" "}
              </li>
            ))}
          </ul>
        </div>
      </section>{" "}
      <AfterPermRoad className="mt-16" />{" "}
      {AFTER_PERM_STEPS.map((step) => {
        const pages = stepPages(step.group);
        return (
          <section key={step.id} id={step.id} aria-labelledby={`${step.id}-h`} className="mt-16 scroll-mt-24 border-t-2 border-border pt-8">
            <div className="grid grid-cols-1 gap-x-10 gap-y-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] [&>*]:min-w-0">
              <div>
                <h2 id={`${step.id}-h`} className="flex items-center gap-3 font-heading text-2xl font-bold">
                  <span aria-hidden="true" className="inline-grid size-8 shrink-0 place-items-center bg-foreground font-mono text-base font-bold text-background">
                    {step.n}
                  </span>{" "}
                  <span>
                    <span className="sr-only">Step {step.n}: </span>
                    <KeepWhole>{step.name}</KeepWhole>
                  </span>
                </h2>{" "}
                {step.where ? <p className="mt-2 text-sm font-semibold text-muted-foreground">{step.where}</p> : null}{" "}
                <p className="mt-2 max-w-md text-base leading-relaxed text-soft">{keepWhole(step.lede)}</p>
              </div>{" "}
              <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                {pages.map((p) => {
                  const line = pageLine(p);
                  return (
                    <li key={p.href} className="border-b border-border py-3">
                      <Link href={p.href} className="link inline-flex min-h-11 items-center gap-2 font-bold">
                        {p.tool ? <CalculatorIcon aria-hidden="true" weight="duotone" className="size-5 shrink-0 text-primary-text" /> : null}
                        <KeepWhole>{p.name}</KeepWhole>
                        {p.tool ? <span className="sr-only"> (calculator)</span> : null}
                      </Link>{" "}
                      {line ? <p className="text-base leading-snug text-soft">{keepWhole(line)}</p> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        );
      })}
    </div>
  );
}
