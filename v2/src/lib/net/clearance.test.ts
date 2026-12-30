import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CLEARANCE_KEPT_MS,
  CLEARANCE_WAIT_MS,
  DISMISSED_QUIET_MS,
  afterChallenge,
  beforeCheckedRequest,
  hasClearance,
  holdClearance,
  primeClearance,
  registerClearanceHost,
  resetClearanceForTests,
  type ClearanceHost,
  type ClearanceRun,
} from "./clearance";

/**
 * Turnstile's clearance, as the data requests see it. The piece mounted in the layouts (DataClearance) runs the
 * widget; this module decides when: before a page's first checked request, once per passage, again after Cloudflare
 * answers a request with its challenge. Every promise here must settle: a request never waits on a check that can't
 * finish.
 */

/** A host whose runs the test settles by hand. */
function manualHost() {
  const runs: { mode: "background" | "person"; settle: (r: ClearanceRun) => void }[] = [];
  const host: ClearanceHost = {
    run: (mode) => new Promise<ClearanceRun>((settle) => runs.push({ mode, settle })),
  };
  return { host, runs };
}

let off: (() => void) | null = null;

beforeEach(() => {
  resetClearanceForTests();
});

afterEach(() => {
  off?.();
  off = null;
  resetClearanceForTests();
  vi.useRealTimers();
});

describe("before a checked request", () => {
  it("doesn't wait at all when nothing on the page can run the check", async () => {
    await expect(beforeCheckedRequest()).resolves.toBeUndefined();
    await expect(afterChallenge()).resolves.toBe(false);
  });

  it("waits for the check running out of sight, then remembers it for the passage", async () => {
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    let sent = false;
    const waiting = beforeCheckedRequest().then(() => {
      sent = true;
    });
    await Promise.resolve();
    expect(runs).toHaveLength(1);
    expect(runs[0]!.mode).toBe("background");
    expect(sent).toBe(false);
    runs[0]!.settle("cleared");
    await waiting;
    expect(sent).toBe(true);
    expect(hasClearance()).toBe(true);
    // The next request goes straight away, and the check doesn't run again.
    await beforeCheckedRequest();
    expect(runs).toHaveLength(1);
  });

  it("sends the request anyway once the wait runs out", async () => {
    vi.useFakeTimers();
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    let sent = false;
    void beforeCheckedRequest().then(() => {
      sent = true;
    });
    await vi.advanceTimersByTimeAsync(CLEARANCE_WAIT_MS - 1);
    expect(sent).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toBe(true);
    expect(runs).toHaveLength(1);
  });

  it("never asks the person out of sight: a check that wants a click lets the request go and isn't run again", async () => {
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    const waiting = beforeCheckedRequest();
    await Promise.resolve();
    runs[0]!.settle("needs-person");
    await waiting;
    expect(hasClearance()).toBe(false);
    primeClearance();
    await beforeCheckedRequest();
    expect(runs).toHaveLength(1);
  });

  it("treats a host that throws as a check that couldn't run", async () => {
    off = registerClearanceHost({ run: () => Promise.reject(new Error("script blocked")) });
    await expect(beforeCheckedRequest()).resolves.toBeUndefined();
    expect(hasClearance()).toBe(false);
  });

  it("stops waiting the moment the request is called off", async () => {
    const { host } = manualHost();
    off = registerClearanceHost(host);
    const controller = new AbortController();
    const waiting = beforeCheckedRequest(controller.signal);
    controller.abort();
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
  });

  it("waits for a person who is answering the check", async () => {
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    const challenged = afterChallenge();
    await Promise.resolve();
    expect(runs.map((r) => r.mode)).toEqual(["person"]);
    let sent = false;
    const next = beforeCheckedRequest().then(() => {
      sent = true;
    });
    await Promise.resolve();
    expect(sent).toBe(false);
    runs[0]!.settle("cleared");
    await expect(challenged).resolves.toBe(true);
    await next;
    expect(sent).toBe(true);
  });
});

describe("after Cloudflare's challenge", () => {
  it("asks the person once for every request it refused at the same time", async () => {
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    const three = [afterChallenge(), afterChallenge(), afterChallenge()];
    await Promise.resolve();
    expect(runs).toHaveLength(1);
    runs[0]!.settle("cleared");
    await expect(Promise.all(three)).resolves.toEqual([true, true, true]);
  });

  it("forgets a clearance Cloudflare no longer honours, and says no when the person closes the panel", async () => {
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    const first = beforeCheckedRequest();
    await Promise.resolve();
    runs[0]!.settle("cleared");
    await first;
    expect(hasClearance()).toBe(true);
    const challenged = afterChallenge();
    expect(hasClearance()).toBe(false);
    await Promise.resolve();
    runs[1]!.settle("dismissed");
    await expect(challenged).resolves.toBe(false);
  });

  it("doesn't reopen a panel the person just closed, and asks again once the quiet ends", async () => {
    vi.useFakeTimers();
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    const first = afterChallenge();
    await Promise.resolve();
    runs[0]!.settle("dismissed");
    await expect(first).resolves.toBe(false);
    await expect(afterChallenge()).resolves.toBe(false);
    expect(runs).toHaveLength(1);
    vi.advanceTimersByTime(DISMISSED_QUIET_MS + 1);
    void afterChallenge();
    await Promise.resolve();
    expect(runs).toHaveLength(2);
    vi.useRealTimers();
  });
});

describe("remembering", () => {
  it("keeps a clearance across a reload for a little less than the passage, then lets it go", async () => {
    vi.useFakeTimers();
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    const first = beforeCheckedRequest();
    await Promise.resolve();
    runs[0]!.settle("cleared");
    await first;
    resetClearanceForTests({ keepStorage: true });
    expect(hasClearance()).toBe(true);
    vi.advanceTimersByTime(CLEARANCE_KEPT_MS);
    expect(hasClearance()).toBe(false);
  });

  it("refreshes the clearance out of sight while a table that reads data is on the page, and stops when it goes", async () => {
    vi.useFakeTimers();
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    const release = holdClearance();
    await Promise.resolve();
    expect(runs).toHaveLength(1);
    runs[0]!.settle("cleared");
    await vi.advanceTimersByTimeAsync(CLEARANCE_KEPT_MS);
    expect(runs).toHaveLength(2);
    expect(runs[1]!.mode).toBe("background");
    runs[1]!.settle("cleared");
    release();
    await vi.advanceTimersByTimeAsync(CLEARANCE_KEPT_MS * 2);
    expect(runs).toHaveLength(2);
  });

  it("runs the check as soon as the piece mounts, for a page that asked first", async () => {
    const release = holdClearance();
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    expect(runs.map((r) => r.mode)).toEqual(["background"]);
    release();
  });

  it("runs nothing on mounting when no page has asked", () => {
    const { host, runs } = manualHost();
    off = registerClearanceHost(host);
    expect(runs).toHaveLength(0);
  });

  it("runs the check again on the next piece when the one running it goes, as on the way from the site into the app", async () => {
    const release = holdClearance();
    const first = manualHost();
    const leave = registerClearanceHost(first.host);
    leave();
    first.runs[0]!.settle("unavailable");
    const second = manualHost();
    off = registerClearanceHost(second.host);
    await vi.waitFor(() => expect(second.runs).toHaveLength(1));
    release();
  });
});
