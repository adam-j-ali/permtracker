/** The questions people type and the page that answers each: the one list, shared with the Telegram bot. */
export * from "@convex/lib/questions";

import { fitsAQuestionClosely, readsAsQuestion } from "@convex/lib/questions";
import { normalizeText } from "@/lib/fuzzy";
import { NAMED_WHOLE } from "@/lib/search/searchedAs";

/** Whether the question a line asks comes before the pages: it reads as one, or fits one closely and names no page whole. */
export const questionComesFirst = (line: string): boolean =>
  readsAsQuestion(line) || (fitsAQuestionClosely(line) && !NAMED_WHOLE.has(normalizeText(line)));
