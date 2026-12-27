// @vitest-environment jsdom
/** A one-time code in an email's button opens its page typed in, and never stays where an address is read. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { codeLink, type CodeUse } from "@convex/lib/codeLink";
import { generateSecureOTP } from "@convex/lib/crypto";
import { carriesEmailedCode, redactAddress, redactNumbers } from "@/lib/analyticsRedact";
import { EMAILED_CODE_BOOT, takeEmailedCode } from "@/lib/auth/emailedCode";
import { returnPathFrom } from "@/lib/auth/returnTo";

const USES: CodeUse[] = ["code", "reset-code", "email-code"];
const CODE = "K7MP4XWQ9RTH";
const boot = () => new Function(EMAILED_CODE_BOOT)();
const openAt = (address: string) => window.history.replaceState(null, "", address);

beforeEach(() => {
  openAt("/");
  for (const use of USES) takeEmailedCode(use);
});

describe("the code in a button's link", () => {
  it.each(USES)("goes after the # for %s, and names nobody", (use) => {
    const link = new URL(codeLink(use, CODE));
    expect(link.search).toBe("");
    expect(link.pathname).not.toContain(CODE);
    expect(link.hash).toBe(`#${use}=${CODE}`);
  });

  it.each(USES)("leaves the address before the page runs, and is taken once, by the page it's for (%s)", (use) => {
    const code = generateSecureOTP();
    const { pathname, hash } = new URL(codeLink(use, code));
    openAt(`${pathname}?next=%2Fcases${hash}`);
    boot();
    expect(window.location.href).not.toContain(code);
    expect(window.location.search).toBe("?next=%2Fcases");
    for (const other of USES) if (other !== use) expect(takeEmailedCode(other)).toBeNull();
    expect(takeEmailedCode(use)).toBe(code);
    expect(takeEmailedCode(use)).toBeNull();
  });

  it("leaves every other # alone", () => {
    for (const hash of ["#faq", "#code", "#code=short", `#codes=${CODE}`, `#code=${CODE}&x=1`]) {
      openAt(`/guides${hash}`);
      boot();
      expect(window.location.hash).toBe(hash);
      expect(takeEmailedCode("code")).toBeNull();
    }
  });

  it("runs first in the page's head", () => {
    const layout = readFileSync(join(process.cwd(), "src/app/layout.tsx"), "utf8");
    const head = layout.slice(layout.indexOf("<head>"));
    const first = head.indexOf("<script");
    expect(head.slice(first).startsWith("<script dangerouslySetInnerHTML={{ __html: EMAILED_CODE_BOOT }} />")).toBe(true);
  });
});

describe("where it didn't run", () => {
  it("the code is taken out of what analytics and error reports send, and PostHog never starts", () => {
    for (const use of USES) {
      const link = codeLink(use, CODE);
      const inReturn = `https://permtracker.app/login?next=${encodeURIComponent(new URL(link).pathname + new URL(link).hash)}`;
      for (const address of [link, inReturn]) {
        expect(redactAddress(address)).not.toContain(CODE);
        expect(redactNumbers(`Failed at ${address}`)).not.toContain(CODE);
        expect(carriesEmailedCode(address)).toBe(true);
      }
    }
    expect(carriesEmailedCode("https://permtracker.app/guides#code")).toBe(false);
    const start = readFileSync(join(process.cwd(), "src/instrumentation-client.ts"), "utf8");
    expect(start).toMatch(/const onPrivatePage =[^;]*carriesEmailedCode\(window\.location\.href\)/);
  });

  it("it's never made part of a return address", () => {
    for (const use of USES) expect(returnPathFrom("?next=%2Fsettings", `#${use}=${CODE}`)).toBe("/settings");
  });
});
