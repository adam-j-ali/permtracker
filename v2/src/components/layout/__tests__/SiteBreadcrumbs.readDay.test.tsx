import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const path = vi.hoisted(() => ({ current: "/perm-by-state" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current, useRouter: () => ({ prefetch: vi.fn(), push: vi.fn() }) }));

const { SiteBreadcrumbs } = await import("../SiteBreadcrumbs");

/** What a phone shows of the stamp: the text left once the parts it hides are out. */
function phoneStamp(updated: string, readAt: string, now: string): string {
  vi.setSystemTime(new Date(now));
  const { container } = render(<SiteBreadcrumbs date={updated} checkedAt={Date.parse(readAt)} />);
  const p = [...container.querySelectorAll("p")].find((n) => n.textContent?.includes("Updated"))!.cloneNode(true) as HTMLElement;
  for (const n of [...p.querySelectorAll(".sr-only, .max-sm\\:sr-only, .hidden")]) n.remove();
  return p.textContent!.replace(/\s+/g, " ").replace(/ ,/g, ",").trim();
}

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a live page's stamp on a phone", () => {
  const evening = "2026-12-26T01:08:00Z"; // 8:08 PM Eastern on Friday, Dec 25

  it("is the time alone while the read is from today", () => {
    expect(phoneStamp("2026-12-25", evening, "2026-12-26T02:00:00Z")).toBe("Live 8:08 PM ET");
  });

  it("names the day the next morning, or 8:08 PM would read as a time still to come", () => {
    expect(phoneStamp("2026-12-25", evening, "2026-12-26T13:45:00Z")).toBe("Live Dec 25, 8:08 PM ET");
    expect(phoneStamp("2026-12-26", evening, "2026-12-26T13:45:00Z")).toBe("Live Dec 25, 8:08 PM ET");
  });
});
