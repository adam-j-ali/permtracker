import { describe, expect, it } from "vitest";
import type { TextStreamPart, ToolSet } from "ai";

import { CHAT_TOOL_NAMES } from "@convex/lib/chatTools";

import { plainDashes, plainDashesTransform } from "../plainDashes";
import { TOOL_DISPLAY_NAMES } from "../toolNames";

async function streamed(chunks: string[]): Promise<string> {
  const source = new ReadableStream<TextStreamPart<ToolSet>>({
    start(c) {
      for (const text of chunks) c.enqueue({ type: "text-delta", id: "1", text });
      c.enqueue({ type: "text-end", id: "1" });
      c.close();
    },
  });
  let out = "";
  for await (const part of source.pipeThrough(plainDashesTransform()()) as unknown as AsyncIterable<TextStreamPart<ToolSet>>) {
    if (part.type === "text-delta") out += part.text;
  }
  return out;
}

describe("plainDashes", () => {
  it("writes a dash between words as a comma and a range as 'to'", () => {
    expect(plainDashes("Which do you mean—the one in Maine – or Oregon — today?")).toBe("Which do you mean, the one in Maine, or Oregon, today?");
    expect(plainDashes("Takes 3–6 months, 2026–2027, $10 – $20, May 1 – June 3.")).toBe("Takes 3 to 6 months, 2026 to 2027, $10 to $20, May 1 to June 3.");
  });

  it("leaves code, links, URLs, case numbers, compounds, lists and table cells alone", () => {
    const kept = "`a — b` [the page](https://x.test/a—b) https://x.test/c—d G-100-26001-000001 Portland–Vancouver\n— item\n| — |\n```\nx — y\n```";
    expect(plainDashes(kept)).toBe(kept);
  });

  it("catches a dash split across chunks, and keeps the last word", async () => {
    expect(await streamed(["You mean ", "—", " the other", " one"])).toBe("You mean, the other one");
    expect(await streamed(["It takes 3", "–", "6 months"])).toBe("It takes 3 to 6 months");
    expect(await streamed(["Run `a ", "— b` now"])).toBe("Run `a — b` now");
    const whole = "One — two—three 4 – 5 `x — y` end";
    expect(await streamed([...whole])).toBe(plainDashes(whole));
  });

  it("comes out the same as cleaning the whole, however it's cut", async () => {
    const whole = "May – June, 50% — 60%. `a — b` and ```\nx — y\n``` then [p](https://x.test/a—b) https://x.test/c—d — end — `z` — 3 – 4";
    for (const size of [1, 2, 3, 5, 7, 11]) {
      const chunks = whole.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!;
      expect(await streamed(chunks)).toBe(plainDashes(whole));
    }
  });

  it("puts a tool's code name in words, set as code or not, however the reply is cut", async () => {
    const whole = "I can check this using tools like `dolQueue` or `findDolCase`. (createCase, `myRoad()`) — `dolQueue then findDolCase` dolQueue — 3 – 4";
    const plain = "I can check this using tools like DOL processing times or Case finder. (Create case, Your road), `DOL processing times then Case finder` DOL processing times, 3 to 4";
    expect(plainDashes(whole)).toBe(plain);
    for (const size of [1, 2, 3, 5, 7, 11, 200]) {
      expect(await streamed(whole.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!)).toBe(plain);
    }
    for (const name of CHAT_TOOL_NAMES) expect(await streamed(["It ran `", name, "` for you"])).toBe(`It ran ${TOOL_DISPLAY_NAMES[name]} for you`);
  });

  it("leaves an English word that is also a tool's name, and an address, alone", () => {
    const kept = "Which consulates are open? Tap navigate. [the page](https://x.test/dolQueue) https://x.test/a/myRoad?b=dolQueue";
    expect(plainDashes(kept)).toBe(kept);
  });

  it("stays quick on a very long reply", async () => {
    const whole = "It takes 3–6 months — maybe more. `a — b` ".repeat(2500) + "```\n" + "x — y\n".repeat(16000);
    expect(whole.length).toBeGreaterThan(200_000);
    const chunks = whole.match(/[\s\S]{1,20}/g)!;
    const started = performance.now();
    const out = await streamed(chunks);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(out).toBe(plainDashes(whole));
  });
});
