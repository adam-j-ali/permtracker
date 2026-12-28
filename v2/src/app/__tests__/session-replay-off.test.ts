import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Session replay is off. It ran for two weeks (Dec 14 to Dec 27 2026), in the signed-in app only, and the Privacy
 * Policy and the Terms say so in the past tense. Turning it on again is one change to those two pages, the recorder's
 * setup in instrumentation-client.ts and this test together.
 */

const SRC = join(process.cwd(), "src");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

describe("session replay is off, as the promise pages say", () => {
  it("the Privacy Policy and the Terms name the two weeks it ran and that they're over", () => {
    const privacy = read("app/(site)/(public)/privacy/page.tsx");
    expect(privacy).toContain("Session replay is off.");
    expect(privacy).toContain("From December 14 to December 27, 2026, it was on in the signed-in app only");
    expect(read("app/(site)/(public)/terms/page.tsx")).toContain("From December 14 to December 27, 2026, session replay was on");
  });

  it("PostHog starts with recording disabled, nothing starts one, and a recording event never leaves", () => {
    const init = read("instrumentation-client.ts");
    expect(init).toContain("disable_session_recording: true");
    expect(init).toContain('if (event.event === "$snapshot") return null;');
    const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((file) => /\.(ts|tsx)$/.test(file) && !/(__tests__|\.test\.)/.test(file));
    expect(files.filter((f) => /startSessionRecording|sessionRecording\.start|disable_session_recording: false/.test(read(f)))).toEqual([]);
  });
});
