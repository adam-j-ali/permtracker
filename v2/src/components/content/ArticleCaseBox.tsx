import Link from "next/link";

import { FindBox } from "@/components/search/FindBox";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { FIND_EXAMPLES } from "@/lib/search/findExamples";
import { STAGE_LINKS, type Stage } from "@/lib/stageLinks";

/**
 * The box at the top of a guide or a post, under its header, for the step the article is about (src/lib/stageLinks.ts).
 *
 * WHY HERE. Most people reading a guide are waiting on a case of their own, and until Nov 11 2026 the only case
 * box on an article sat after its last paragraph, where almost nobody reached it. Every other page opens with its
 * search, and an article is no exception: the box is one line under the header on a wide screen (the first
 * screen), and on a phone it's the first thing after the header's picture, before the article's first paragraph.
 *
 * WHY BY STEP (Nov 29 2026). Every article opened asking for a PERM case number, the I-485 and visa bulletin guides
 * too, though their readers finished PERM long ago: a reader past PERM gets the USCIS receipt box, the bulletin's
 * tools or the consulates instead.
 *
 * The box at the article's end (ContentCTA) stays: it's the next step for someone who read to the bottom.
 */
export function ArticleCaseBox({ stage = "perm" }: { stage?: Stage }) {
  const box = STAGE_LINKS[stage].box;
  return (
    <aside aria-label="Check a case" className="border-b-2 border-border bg-background print:hidden">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-2 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:gap-6">
        {box === "receipt" ? (
          <>
            <p className="text-base font-semibold lg:shrink-0">Waiting on USCIS?</p>{" "}
            <FindBox className="w-full lg:max-w-2xl" examples={FIND_EXAMPLES} source="article-top" />
          </>
        ) : box === "bulletin" ? (
          <TopLinks
            question="Waiting for your priority date?"
            links={[
              { href: "/tools/priority-date-calculator", label: "Check your date against every bulletin" },
              { href: "/visa-bulletin#bulletin-alert", label: "Email me when my cutoff moves" },
            ]}
          />
        ) : box === "consulate" ? (
          <TopLinks
            question="Waiting on a visa interview?"
            links={[
              { href: "/consular-posts", label: "Find your consulate" },
              { href: "/nvc-waiting-list", label: "The National Visa Center's backlog" },
            ]}
          />
        ) : (
          <>
            <p className="text-base font-semibold lg:shrink-0">
              {box === "wage" ? "Waiting on a wage request?" : box === "dol" ? "Looking up a DOL case?" : "Waiting on a PERM case?"}
            </p>{" "}
            <UniversalCaseBox className="w-full lg:max-w-2xl" source="article-top" flatFinder />
          </>
        )}
      </div>
    </aside>
  );
}

function TopLinks({ question, links }: { question: string; links: { href: string; label: string }[] }) {
  return (
    <>
      <p className="text-base font-semibold lg:shrink-0">{question}</p>{" "}
      <ul className="flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="link inline-flex min-h-[44px] items-center text-base font-bold">
              {l.label}
            </Link>{" "}
          </li>
        ))}
      </ul>
    </>
  );
}
