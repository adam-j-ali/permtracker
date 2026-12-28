/**
 * A long note, met as one line.
 *
 * A one-line gist, written for the note, with the original words verbatim one
 * tap away: nothing is rewritten, so no fact changes, and the full text stays
 * in the HTML for search and answer engines.
 *
 * Plain `<details>`: keyboard and screen-reader correct, works before
 * hydration and with scripts off, and find-in-page opens it. Use FinePrint for
 * provenance and method notes (its summary names what is inside); use this
 * where the gist IS the point and the rest is the reasoning behind it.
 */
import { isValidElement, type ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { FoldCaret } from "@/components/data/Fold";
import { cn } from "@/lib/utils";

/** The plain text of a React node: strings and numbers, through children. */
export function plainText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return plainText(props.children);
  }
  return "";
}

/** Words in a node's text. */
export function wordCount(node: ReactNode): number {
  return plainText(node).split(/\s+/).filter(Boolean).length;
}

// Tokens a full stop does not end a sentence after: initials (U.S.), and the
// abbreviations this site's copy uses.
const NOT_AN_END = /^(?:(?:[A-Z]\.){1,3}|e\.g\.|i\.e\.|vs\.|No\.|St\.|Inc\.|Co\.|Ltd\.|approx\.)$/;

/** The first sentence of a text, for a gist. */
export function firstSentence(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  const re = /[.!?](?=\s+[A-Z0-9“"(])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const head = t.slice(0, m.index + 1);
    const last = head.split(" ").pop() ?? "";
    if (NOT_AN_END.test(last)) continue;
    return head;
  }
  return t;
}

export function MoreText({
  gist,
  children,
  className = "",
  size = "base",
  gistOpensNote = false,
}: {
  /** One short sentence: what the note says. Always visible. */
  gist: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** "sm" inside a caption or a note band. */
  size?: "sm" | "base";
  /** The gist is the note's own first sentence: it gives way to the note when the fold opens, so it's never read twice. */
  gistOpensNote?: boolean;
}) {
  return (
    <details className={`group group/fold max-w-3xl ${className}`}>
      <summary className={`flex min-h-[44px] cursor-pointer list-none items-baseline gap-x-2 py-1 leading-relaxed text-soft [&::-webkit-details-marker]:hidden ${size === "sm" ? "text-sm" : "text-base"}`}>
        <span>
          {gistOpensNote ? <span className="group-open:hidden">{keepWhole(gist)}</span> : keepWhole(gist)}{" "}
          {/* One piece, so the arrow never drops to a line of its own. */}
          <span className="whitespace-nowrap">
            <span className="font-bold link group-open:hidden">More</span>{" "}
            {gistOpensNote ? <span className="hidden font-bold link group-open:inline">Less</span> : null}{" "}
            <FoldCaret className="inline size-4 align-text-bottom" />
          </span>
        </span>
      </summary>{" "}
      <div className="mt-1 [&>*+*]:mt-2">{children}</div>
    </details>
  );
}

/** Words a note may run before it folds to its first sentence. */
export const NOTE_WORDS = 28;

/** A note under a figure or a list: whole when it's short, folded to its own first sentence when it isn't. */
export function LongNote({ note, className }: { note: ReactNode; className?: string }) {
  const words = "text-sm leading-relaxed text-muted-foreground";
  if (wordCount(note) <= NOTE_WORDS) return <p className={cn("max-w-3xl", words, className)}>{note}</p>;
  return (
    <MoreText gist={firstSentence(plainText(note))} gistOpensNote size="sm" className={className}>
      <p className={words}>{note}</p>
    </MoreText>
  );
}
