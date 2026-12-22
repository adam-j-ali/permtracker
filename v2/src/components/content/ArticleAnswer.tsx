import Link from "next/link";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";

/**
 * The answer at the top of an article whose title asks a question: one line and the next thing to do, above the
 * article's summary, so both are on a phone's first screen. A figure in the line is read from the data the article
 * already shows, never typed, and a line with no figure to read isn't drawn.
 */

function Answer({ line, href, label }: { line: ReactNode; href: string; label: string }) {
  return (
    <div className="mt-4 max-w-2xl">
      <p className="text-lg leading-relaxed text-foreground" data-answer="">
        {line}
      </p>{" "}
      <Link href={href} className={`${buttonVariants()} mt-3`}>
        {label}
      </Link>
    </div>
  );
}

async function TransferredAnswer() {
  const summary = await getReportedSummary().catch(softFail("ArticleAnswer.transferred", null));
  const move = summary?.steps.find((s) => s.id === "i485-office")?.median;
  const card = summary?.steps.find((s) => s.id === "office-gc")?.median;
  if (move == null || card == null) return null;
  return (
    <Answer
      line={keepWhole(
        `The move came ${formatInt(move)} days after filing, and the green card ${formatInt(card)} days after the move, in the middle reported case.`,
      )}
      href="/uscis-case-status"
      label="Check my receipt"
    />
  );
}

const ANSWERS: Record<string, () => ReactNode> = {
  "guides/uscis-silent-updates": () => (
    <Answer
      line={keepWhole(
        "A silent update is a new date or code in your USCIS account while the public status stays the same. It isn't a decision.",
      )}
      href="/uscis-account-reader"
      label="Read your account's codes"
    />
  ),
  "guides/i485-transferred-to-field-office": () => <TransferredAnswer />,
};

export function articleAnswer(type: string, slug: string): ReactNode {
  return ANSWERS[`${type}/${slug}`]?.() ?? null;
}
