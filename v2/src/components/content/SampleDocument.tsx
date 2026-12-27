import { Fragment } from "react";

import { ArticleFigure } from "@/components/content/ArticleFigure";
import { CopyButton } from "@/components/ui/copy-button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { citationRuns } from "@/lib/content/citationRuns";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

/** A line that opens a part: "5. HIRES (§ 656.17(g)(1))", "B. OWNERSHIP AND RELATIONSHIPS". A question ("2. FEIN:") doesn't. */
const PART_HEADING = /^(?:\d+|[A-Z])\. [A-Z.]{3,}(?=[ ,-]|$)/;

interface SamplePart {
  heading?: string;
  body: string;
}

function sampleParts(lines: readonly string[]): SamplePart[] {
  const parts: { heading?: string; lines: string[] }[] = [{ lines: [] }];
  for (const line of lines) {
    if (PART_HEADING.test(line)) parts.push({ heading: line, lines: [] });
    else parts[parts.length - 1]!.lines.push(line);
  }
  return parts.map(({ heading, lines: own }) => ({ heading, body: own.join("\n").trim() })).filter((p) => p.heading !== undefined || p.body !== "");
}

/** Text as runs, each a blank to fill in ("[date]", with any brackets inside it) or the words between. */
function blankRuns(text: string): { text: string; blank: boolean }[] {
  const runs: { text: string; blank: boolean }[] = [];
  let depth = 0;
  let from = 0;
  const cut = (to: number, blank: boolean) => {
    if (to > from) runs.push({ text: text.slice(from, to), blank });
    from = to;
  };
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "[" && depth++ === 0) cut(i, false);
    else if (text[i] === "]" && depth > 0 && --depth === 0) cut(i + 1, true);
  }
  cut(text.length, false);
  return runs;
}

function SampleText({ children }: { children: string }) {
  return blankRuns(children).map((run, i) => {
    const words = citationRuns(run.text).map((r, j) =>
      r.cite ? (
        <span key={j} className="whitespace-nowrap">
          {r.text}
        </span>
      ) : (
        <KeepWhole key={j}>{r.text}</KeepWhole>
      ),
    );
    return run.blank ? (
      <mark key={i} className={cn("box-decoration-clone px-0.5 text-foreground", CASE_STATUS_FILL.wait)}>
        {words}
      </mark>
    ) : (
      <Fragment key={i}>{words}</Fragment>
    );
  });
}

/**
 * A sample document in an article (a ```document block): the sheet itself, its first line as the title, its lettered
 * or numbered parts ruled apart, and every bracketed blank marked. It copies as the plain text it was written in.
 */
export function SampleDocument({ text }: { text: string }) {
  const [title = "", ...rest] = text.trim().split("\n");
  return (
    <ArticleFigure>
      <div className="border-2 border-foreground bg-card shadow-hard-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-foreground bg-muted p-3 sm:px-5">
          <p className="min-w-0 basis-60 grow font-heading text-base font-bold leading-snug">{title}</p>{" "}
          <CopyButton text={text.trim()} label="Copy the sample" />
        </div>{" "}
        {sampleParts(rest).map((part) => (
          <div key={part.heading ?? "opening"} className="border-b border-border px-3 py-4 last:border-b-0 sm:px-5">
            {part.heading ? (
              <p className="mb-2 text-base font-bold leading-snug">
                <SampleText>{part.heading}</SampleText>
              </p>
            ) : null}{" "}
            <p className="whitespace-pre-wrap text-base leading-relaxed [overflow-wrap:anywhere]">
              <SampleText>{part.body}</SampleText>
            </p>
          </div>
        ))}
      </div>
    </ArticleFigure>
  );
}
