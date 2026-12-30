import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowDownIcon, ArrowRightIcon, BellSimpleIcon, CalculatorIcon, UserPlusIcon } from "@phosphor-icons/react/ssr";

import { choiceVariants } from "@/components/ui/choice";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CALCULATOR_PAGES, type SitePage } from "@/lib/siteMap";
import { STAGE_LINKS, linksFor, linksToItsOwnPage, type Stage, type StageLinks } from "@/lib/stageLinks";
import { cn } from "@/lib/utils";
import { CaseNextStep } from "./CaseNextStep";
import { ReceiptNextStep } from "./ReceiptNextStep";
import { BulletinNextStep, ConsulateNextStep } from "./StepNextBoxes";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The end of a page, for the step it's about (src/lib/stageLinks.ts): the box that asks for what the reader holds at
 * that step, then the road around it. The data pages (DataShell) and every guide and post (ContentCTA) end with these.
 */
export function StageClosingBox({ stage, source, className, pathname }: {
  stage: Stage;
  source: string;
  className?: string;
  /** The page the box stands on, from the frame that draws it on any page, so it never links back to itself. */
  pathname?: string;
}) {
  const { box } = STAGE_LINKS[stage];
  const month = box === "perm" ? "/perm-queue#month-alert" : box === "wage" ? "/pwd-cases#month-alert" : null;
  return (
    <div className={className}>
      {box === "receipt" ? (
        <ReceiptNextStep />
      ) : box === "bulletin" ? (
        <BulletinNextStep />
      ) : box === "consulate" ? (
        <ConsulateNextStep />
      ) : (
        <CaseNextStep question="Waiting on a case?" source={source} />
      )}{" "}
      <OtherWaysIn month={month && pathname && linksToItsOwnPage(month, pathname) ? null : month} />
    </div>
  );
}

/** Under the box, for a reader with no number to type: the email for their filing month, and the free account. */
function OtherWaysIn({ month }: { month: string | null }) {
  const way = cn(choiceVariants({ on: false }), "h-full w-full gap-2 py-2 font-semibold sm:w-auto");
  return (
    <ul className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap print:hidden">
      {month ? (
        <li>
          <Link href={month} className={way}>
            <BellSimpleIcon className="size-5 shrink-0 text-primary-text" weight="duotone" aria-hidden="true" />
            <span>No number? Email me when DOL reaches my month</span>
          </Link>
        </li>
      ) : null}{" "}
      <li>
        <IntentLink href="/signup?side=waiting" className={way}>
          <UserPlusIcon className="size-5 shrink-0 text-primary-text" weight="duotone" aria-hidden="true" />
          <span>Keep your dates in a free account</span>
        </IntentLink>
      </li>
    </ul>
  );
}

/** Whether the step's box already signs the reader up for the step's alert, so the strip needn't offer it twice. */
export function boxCarriesAlert(links: Pick<StageLinks, "box" | "alert">): boolean {
  const kind = links.alert.href;
  if (links.box === "receipt") return kind === "/uscis-case-status";
  if (links.box === "bulletin") return kind.startsWith("/visa-bulletin");
  if (links.box === "wage") return kind.endsWith("#wage");
  if (links.box === "perm" || links.box === "dol") return kind.endsWith("#case");
  return false;
}

function Tile({ label, here, children }: { label: string; here?: boolean; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        "flex min-h-[44px] flex-col justify-center bg-tint px-4 py-3 sm:flex-1",
        // The reader's own step: a lime edge marks "you", never a wash.
        here ? "border-l-4 border-primary" : null,
      )}
      aria-current={here ? "step" : undefined}
    >
      <span className="text-sm text-soft">{label}</span>{" "}
      {children}
    </li>
  );
}

function Arrow() {
  return (
    <li aria-hidden="true" className="flex items-center justify-center text-primary-text">
      <ArrowDownIcon className="size-5 sm:hidden" weight="bold" />
      <ArrowRightIcon className="hidden size-5 sm:block" weight="bold" />
    </li>
  );
}

function PageLink({ page }: { page: SitePage }) {
  return (
    <IntentLink href={page.href} className="link inline-flex min-h-[44px] items-center font-bold">
      <KeepWhole>{page.name}</KeepWhole>
    </IntentLink>
  );
}

/**
 * The step before, this step and the next, drawn as a short road, then the step's tool, its alert where the box above
 * doesn't carry it, and the pages one step over. The calculators index lists every calculator, so its foot names none
 * a second time.
 */
export function StageRoad({ stage, pathname, className, alertSaid = false }: { stage: Stage; pathname: string; className?: string; alertSaid?: boolean }) {
  const links = STAGE_LINKS[stage];
  const { before, next, tool, also } = linksFor(stage, pathname);
  // Said once: the box above may carry it, or the page may have offered it in its own line.
  const alert = alertSaid || boxCarriesAlert(links) ? null : links.alert;
  const more: { href: string; name: string; icon?: "tool" | "alert" }[] = [
    ...(tool ? [{ ...tool, icon: "tool" as const }] : []),
    ...(alert ? [{ href: alert.href, name: alert.label, icon: "alert" as const }] : []),
    ...also,
  ].filter((m) => !(pathname === "/calculators" && CALCULATOR_PAGES.some((c) => c.href === m.href)));
  return (
    <nav aria-label="Where this step leads" className={cn("print:hidden", className)} data-stage={stage}>
      <h2 className={CARD_TITLE}>Where this step leads</h2>{" "}
      <ol className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-stretch">
        {before ? (
          <>
            <Tile label="The step before">
              <PageLink page={before} />
            </Tile>{" "}
            <Arrow />{" "}
          </>
        ) : null}
        <Tile label="You're here" here>
          <span className="font-bold">
            <KeepWhole>{links.name}</KeepWhole>
          </span>
        </Tile>{" "}
        {next.length > 0 ? (
          <>
            <Arrow />{" "}
            <Tile label={next.length > 1 ? "Next, one of these" : "The next step"}>
              <span className="flex flex-col gap-1">
                {next.map((p) => (
                  <span key={p.href}>
                    <PageLink page={p} />{" "}
                  </span>
                ))}
              </span>
            </Tile>
          </>
        ) : null}
      </ol>{" "}
      {more.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
          {more.map((m) => (
            <li key={m.href}>
              <IntentLink href={m.href} className="link inline-flex min-h-[44px] items-center gap-2 text-base">
                {m.icon === "tool" ? <CalculatorIcon className="size-5 shrink-0 text-primary-text" weight="duotone" aria-hidden="true" /> : null}
                {m.icon === "alert" ? <BellSimpleIcon className="size-5 shrink-0 text-primary-text" weight="duotone" aria-hidden="true" /> : null}
                <KeepWhole>{m.name}</KeepWhole>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      ) : null}
    </nav>
  );
}
