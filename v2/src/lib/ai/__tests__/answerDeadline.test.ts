/** A reply never runs past its limit, and what it leaves behind is a whole message: nothing open, nothing claimed. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UIMessageChunk } from "ai";

import { CHAT_ANSWER_LIMIT_MS, withAnswerDeadline } from "../answerDeadline";

const DAY = new Date("2026-12-22T12:00:00Z");
beforeEach(() => void vi.useFakeTimers({ now: DAY }));
afterEach(() => void vi.useRealTimers());

/** A stream that sends `chunks`, then ends or hangs. */
const source = (chunks: UIMessageChunk[], hangs: boolean) =>
  new ReadableStream<UIMessageChunk>({
    start(c) {
      for (const x of chunks) c.enqueue(x);
      if (!hangs) c.close();
    },
  });

async function run(chunks: UIMessageChunk[], hangs: boolean) {
  const onDeadline = vi.fn();
  const onEnd = vi.fn();
  const out: UIMessageChunk[] = [];
  const reading = (async () => {
    const reader = withAnswerDeadline(source(chunks, hangs), { startedAt: Date.now(), onDeadline, onEnd }).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      out.push(value);
    }
  })();
  await vi.advanceTimersByTimeAsync(CHAT_ANSWER_LIMIT_MS);
  await reading;
  return { out, onDeadline, onEnd };
}

describe("withAnswerDeadline", () => {
  it("ends inside a minute", () => expect(CHAT_ANSWER_LIMIT_MS).toBeLessThan(60_000));

  it("keeps the words written and closes them, so Continue can carry on", async () => {
    const { out, onDeadline, onEnd } = await run(
      [{ type: "start-step" }, { type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Your case" }],
      true,
    );
    expect(out.slice(3)).toEqual([{ type: "text-end", id: "1" }, { type: "finish-step" }, { type: "finish", messageMetadata: { cutShort: "time" } }]);
    expect(onDeadline).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith({ ended: "time", durationMs: CHAT_ANSWER_LIMIT_MS, firstWordMs: 0 });
  });

  it("keeps a reply whose tool was running, and never says the change didn't happen", async () => {
    const { out } = await run([{ type: "tool-input-available", toolCallId: "t", toolName: "updateCase", input: {} }], true);
    expect(out[1]).toMatchObject({ type: "tool-output-error", toolCallId: "t", errorText: expect.stringContaining("Check whether it went through") });
    expect(out[2]).toMatchObject({ type: "finish" });
  });

  it("is an error when there's nothing to show", async () => {
    const { out } = await run([{ type: "start-step" }], true);
    expect(out.at(-1)).toMatchObject({ type: "error" });
  });

  it("leaves a reply that finished alone", async () => {
    const words: UIMessageChunk[] = [{ type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Hi" }, { type: "text-end", id: "1" }, { type: "finish" }];
    const { out, onDeadline, onEnd } = await run(words, false);
    expect(out).toEqual(words);
    expect(onDeadline).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ended: "done" }));
  });
});
