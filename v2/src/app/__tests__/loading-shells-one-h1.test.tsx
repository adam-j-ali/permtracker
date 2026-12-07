// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

/**
 * A page that reads its address streams: the server sends the route's loading picture first and the page after it,
 * so the raw HTML holds both. Its <h1> belongs to the page alone: the loading picture shows the same title in the same
 * type, as a paragraph, or the raw HTML carries two or three <h1>s (the page checks refused the Dec 7 2026 build for it:
 * /sponsor-finder 2, /uscis-case-status 3, /uscis-decisions 2).
 */
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("receipt=IOE0000000012") }));
vi.mock("@/components/tools/UscisReceiptForm", () => ({ UscisReceiptForm: () => null }));
vi.mock("@/components/ui/skeleton", () => ({ Skeleton: () => null }));

import { DecisionsHead } from "../(site)/(public)/uscis-decisions/DecisionsShell";
import DecisionsLoading from "../(site)/(public)/uscis-decisions/loading";
import { UscisStatusHeading, UscisStatusLoading } from "../(site)/(public)/uscis-case-status/UscisStatusShell";
import { SponsorFinderHead, SponsorFinderLoading } from "../(site)/(public)/sponsor-finder/SponsorFinderShell";
import { WageLevelsHead, WageLevelsLoading } from "../(site)/(public)/tools/wage-levels/WageLevelsShell";
import { CompareHead, CompareLoading } from "../(site)/(public)/perm-employers/compare/CompareShell";

const cases = [
  ["USCIS decisions by day", () => <DecisionsHead />, () => <DecisionsLoading />],
  ["Check your USCIS case status", () => <UscisStatusHeading />, () => <UscisStatusLoading live={true} />],
  ["Find a green card sponsor", () => <SponsorFinderHead />, () => <SponsorFinderLoading />],
  ["Prevailing wage levels", () => <WageLevelsHead />, () => <WageLevelsLoading />],
  ["Compare two employers", () => <CompareHead />, () => <CompareLoading />],
] as const;

describe("loading pictures leave the <h1> to the page", () => {
  for (const [title, head, loading] of cases) {
    it(`${title}: the page's head is the <h1>, the loading picture shows the title with none`, () => {
      const page = render(head());
      expect(page.container.querySelectorAll("h1")).toHaveLength(1);
      page.unmount();
      const shell = render(loading());
      expect(shell.container.querySelectorAll("h1")).toHaveLength(0);
      expect(shell.container.textContent).toContain(title);
    });
  }
});
