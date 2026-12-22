import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SKIPPED_ID, mailClient, sendsRealMail } from "../lib/realMail";
import { workerCanSend } from "../lib/ownerWorker";

const DEV = { CONVEX_CLOUD_URL: "https://example-dev-1.convex.cloud", SITE_URL: "http://localhost:3000" };

describe("a development deployment never emails anyone", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("only the deployment behind the live site sends", () => {
    expect(sendsRealMail({ ...DEV, SITE_URL: "https://permtracker.app" })).toBe(true);
    expect(sendsRealMail(DEV)).toBe(false);
    expect(sendsRealMail({ CONVEX_CLOUD_URL: DEV.CONVEX_CLOUD_URL })).toBe(false);
    expect(sendsRealMail({ ...DEV, SITE_URL: "https://permtracker.app.example.com" })).toBe(false);
    expect(sendsRealMail({ ...DEV, DEV_SENDS_REAL_MAIL: "on" })).toBe(true);
  });

  it("nothing leaves for Resend or the owner's mail Worker", async () => {
    for (const [k, v] of Object.entries(DEV)) vi.stubEnv(k, v);
    vi.stubEnv("OWNER_MAIL_URL", "https://mail.example.com");
    vi.stubEnv("OWNER_MAIL_KEY", "k");
    vi.stubEnv("OWNER_INBOXES", "owner@example.com");
    const calls = vi.fn();
    vi.stubGlobal("fetch", calls);
    const sent = await mailClient("re_test").emails.send({ from: "a@example.com", to: "b@example.com", subject: "s", text: "t" });
    expect(sent.data?.id).toBe(SKIPPED_ID);
    expect(calls).not.toHaveBeenCalled();
    expect(workerCanSend("owner@example.com")).toBe(false);
  });

  it("no file makes a Resend client of its own", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return n === "_generated" || n === "__tests__" ? [] : walk(p);
        return p.endsWith(".ts") && !p.endsWith(".test.ts") ? [p] : [];
      });
    const own = walk(join(__dirname, "..")).filter((f) => /new Resend\w*\(|import\("resend"\)/.test(readFileSync(f, "utf8")));
    expect(own.map((f) => f.split("/").slice(-2).join("/"))).toEqual(["lib/realMail.ts"]);
  });
});
