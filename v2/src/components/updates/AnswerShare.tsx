import ShareButtons from "@/components/content/ShareButtons";
import { cn } from "@/lib/utils";

/**
 * The page's own answer, ready to send: one row of apps and a copy button, never the sentence printed twice. Pass the
 * sentence the page renders, never a second wording of it.
 */
export function AnswerShare({ line, path, className }: { line: string; path: string; className?: string }) {
  return (
    <div className={cn("mt-4", className)}>
      <ShareButtons title={line} url={path} sentence />
    </div>
  );
}
