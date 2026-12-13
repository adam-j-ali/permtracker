import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { inReplayWindow, REPLAY_FROM, REPLAY_UNTIL } from "@/lib/replayWindow";

/**
 * Session replay runs only in the window the Privacy Policy and the Terms name (Dec 14 to Dec 27 2026), only in the
 * signed-in app, masked. PostHog starts with recording disabled; one component, mounted in the signed-in layout alone,
 * starts it inside the window through the analytics wrapper (which skips anyone with analytics off). Before Nov 10 2026
 * the signed-in layout started a recording and one dashboard setting was all that kept it off.
 *
 * Changing the window is one change to those two pages, src/lib/replayWindow.ts and this test together.
 */

const SRC = join(process.cwd(), "src");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

describe("session replay only in the window the promise pages name", () => {
  it("the Privacy Policy and the Terms name the window and the signed-in app", () => {
    const privacy = read("app/(site)/(public)/privacy/page.tsx");
    const terms = read("app/(site)/(public)/terms/page.tsx");
    for (const page of [privacy, terms]) {
      expect(page).toContain("From December 14 to December 27, 2026, session replay is on");
      expect(page).toMatch(/signed-in app only/);
    }
    expect(privacy).toContain("It switches itself off after December 27, 2026");
  });

  it("the window is those days, Eastern, both ends included", () => {
    expect([REPLAY_FROM, REPLAY_UNTIL]).toEqual(["2026-12-14", "2026-12-27"]);
    expect(inReplayWindow("2026-12-13")).toBe(false);
    expect(inReplayWindow("2026-12-14")).toBe(true);
    expect(inReplayWindow("2026-12-27")).toBe(true);
    expect(inReplayWindow("2026-12-28")).toBe(false);
  });

  it("PostHog starts with recording disabled, every input and all text masked", () => {
    const init = read("instrumentation-client.ts");
    expect(init).toContain("disable_session_recording: true");
    expect(init).toMatch(/session_recording: \{\n\s+maskAllInputs: true,\n\s+maskTextSelector: "\*",/);
  });

  it("only the analytics wrapper starts a recording, only the replay window calls it, only the signed-in layout mounts that", () => {
    const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((file) => /\.(ts|tsx)$/.test(file) && !/(__tests__|\.test\.)/.test(file));
    expect(files.filter((f) => /startSessionRecording|sessionRecording\.start/.test(read(f)))).toEqual(["lib/analytics.ts"]);
    expect(files.filter((f) => /analytics\.startReplay\(/.test(read(f)))).toEqual(["components/analytics/ReplayWindow.tsx"]);
    expect(files.filter((f) => /<ReplayWindow\b/.test(read(f)))).toEqual(["app/(authenticated)/layout.tsx"]);
    expect(read("components/analytics/ReplayWindow.tsx")).toContain("inReplayWindow(");
    expect(read("lib/analytics.ts")).toMatch(/function startReplay\(\): void \{\n  if \(analyticsOffHere\(\)\) return;/);
  });

  it("stops on leaving the app, signing out and switching analytics off", () => {
    expect(read("components/analytics/ReplayWindow.tsx")).toContain("return () => analytics.stopReplay();");
    const wrapper = read("lib/analytics.ts");
    expect(wrapper).toMatch(/stopRecordingQuietly\(\);\n\s+posthog\.reset\(\);/);
    expect(wrapper.match(/stopRecordingQuietly\(\);\n\s+posthog\.opt_out_capturing\(\);/g)).toHaveLength(2);
  });

  it("records no request addresses, headers, bodies or console lines, and scrubs every recording event", () => {
    const init = read("instrumentation-client.ts");
    for (const setting of [
      "network_timing: false",
      "maskAttributeFn: (name: string, value: string) => maskReplayAttribute(name, value)",
      "compress_events: false",
      "recordHeaders: false",
      "recordBody: false",
      "maskCapturedNetworkRequestFn:",
      "enable_recording_console_log: false",
    ]) {
      expect(init).toContain(setting);
    }
    expect(init).toMatch(/if \(event\.event === "\$snapshot"\) \{\n\s+if \(!isAppPath\(window\.location\.pathname\)\) return null;\n\s+scrubSnapshotEvent\(event\);/);
  });
});
