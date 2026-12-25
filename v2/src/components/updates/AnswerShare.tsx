import { ShareLine } from "@/components/updates/ShareLine";
import { PhoneFold } from "@/components/ui/phone-fold";
import { easternDay } from "@convex/lib/time";

/**
 * The page's own answer as one line for a chat, with this page typed out after it: folded on a phone, open beside
 * the answer on a wider screen. Pass the sentence the page renders, never a second wording of it.
 */
export function AnswerShare({ line, path, apps = true }: { line: string; path: string; apps?: boolean }) {
  return (
    <PhoneFold phoneOnly plain className="mt-2" title={<span className="font-bold">Share this line</span>}>
      <ShareLine
        className="mt-2"
        quiet
        apps={apps}
        line={`${line} permtracker.app${path}`}
        day={easternDay()}
        event="answer_line_shared"
      />
    </PhoneFold>
  );
}
