/**
 * One reply's time limit. A reply that reaches it ends where it is: the words written stay, a tool still running is
 * marked as not finished, and the panel offers Continue (cutShort "time"). A reply with nothing to show by then is an
 * error, so the panel says so and the person can send again. Either way nobody watches a reply that never ends.
 */
import type { UIMessageChunk } from "ai";

import type { CutShort } from "./limits";

/** From the request to the last word: under a minute, with room left to send the ending. */
export const CHAT_ANSWER_LIMIT_MS = 55_000;

const TOO_LONG = "The assistant took too long to answer. Ask again in a moment.";
// A change may have gone through after the reply stopped waiting for it, so the words never say it didn't.
const TOOL_UNFINISHED = "This didn't report back in time. Check whether it went through before trying it again.";

export type AnswerEnd = "done" | "time" | "error" | "stopped";
export interface AnswerTiming {
  ended: AnswerEnd;
  durationMs: number;
  /** When the first word showed, or null when none did. */
  firstWordMs: number | null;
}

/** The chunks that close what a reply left open, in the order the panel reads them. */
class OpenParts {
  private text = new Set<string>();
  private reasoning = new Set<string>();
  /** Tool calls with no result yet: the tool's name, and whether its input had fully arrived. */
  private tools = new Map<string, { toolName: string; ready: boolean }>();
  private inStep = false;
  /** Something the person can see: words, or a tool's result. */
  shown = false;

  read(c: UIMessageChunk): void {
    switch (c.type) {
      case "text-start": this.text.add(c.id); break;
      case "text-delta": if (c.delta) this.shown = true; break;
      case "text-end": this.text.delete(c.id); break;
      case "reasoning-start": this.reasoning.add(c.id); break;
      case "reasoning-end": this.reasoning.delete(c.id); break;
      case "tool-input-start": this.tools.set(c.toolCallId, { toolName: c.toolName, ready: false }); break;
      case "tool-input-available": this.tools.set(c.toolCallId, { toolName: c.toolName, ready: true }); break;
      case "tool-input-error":
      case "tool-output-error":
      case "tool-output-denied": this.tools.delete(c.toolCallId); break;
      case "tool-output-available":
        if (!c.preliminary) this.tools.delete(c.toolCallId);
        this.shown = true;
        break;
      case "start-step": this.inStep = true; break;
      case "finish-step": this.inStep = false; break;
    }
  }

  close(): UIMessageChunk[] {
    const out: UIMessageChunk[] = [];
    for (const id of this.reasoning) out.push({ type: "reasoning-end", id });
    for (const id of this.text) out.push({ type: "text-end", id });
    for (const [toolCallId, { toolName, ready }] of this.tools) {
      out.push(
        ready
          ? { type: "tool-output-error", toolCallId, errorText: TOOL_UNFINISHED }
          : { type: "tool-input-error", toolCallId, toolName, input: {}, errorText: TOOL_UNFINISHED },
      );
    }
    // A tool already running may have made its change, so the reply is kept rather than dropped as an error.
    if ([...this.tools.values()].some((t) => t.ready)) this.shown = true;
    if (this.inStep) out.push({ type: "finish-step" });
    return out;
  }
}

/**
 * `source` with the limit held. `startedAt` is when the request came in. `onDeadline` stops the work behind the
 * stream; `onEnd` hears once how the reply ended and how long it took.
 */
export function withAnswerDeadline(
  source: ReadableStream<UIMessageChunk>,
  opts: { startedAt: number; limitMs?: number; onDeadline: () => void; onEnd: (t: AnswerTiming) => void },
): ReadableStream<UIMessageChunk> {
  const reader = source.getReader();
  const open = new OpenParts();
  let firstWordMs: number | null = null;
  let ended: AnswerEnd | null = null;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const end = (how: AnswerEnd) => {
    if (ended) return;
    ended = how;
    clearTimeout(timer);
    opts.onEnd({ ended: how, durationMs: Date.now() - opts.startedAt, firstWordMs });
  };

  return new ReadableStream<UIMessageChunk>({
    start(controller) {
      timer = setTimeout(() => {
        if (ended) return;
        const closing = open.close();
        for (const c of closing) controller.enqueue(c);
        controller.enqueue(
          open.shown
            ? { type: "finish", messageMetadata: { cutShort: "time" satisfies CutShort } }
            : { type: "error", errorText: TOO_LONG },
        );
        controller.close();
        end("time");
        opts.onDeadline();
        reader.cancel().catch(() => {}); // the work behind it is already stopped
      }, Math.max(0, opts.startedAt + (opts.limitMs ?? CHAT_ANSWER_LIMIT_MS) - Date.now()));
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (ended) return;
        if (done) {
          controller.close();
          end(failed ? "error" : "done");
          return;
        }
        open.read(value);
        if (value.type === "text-delta" && value.delta) firstWordMs ??= Date.now() - opts.startedAt;
        if (value.type === "error") failed = true;
        if (value.type === "abort") end("stopped");
        controller.enqueue(value);
      } catch (error) {
        if (ended) return;
        end("error");
        controller.error(error);
      }
    },
    cancel(reason) {
      end("stopped");
      return reader.cancel(reason);
    },
  });
}
