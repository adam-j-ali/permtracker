import { describe, expect, it, vi } from "vitest";

/**
 * What the assistant is told about the page someone is on: the page itself and the case it shows, which is what the
 * Privacy Policy's "AI Chat Assistant" names. Never what's typed in the case search box (it can be a client's name), the
 * filters picked, or which cases are showing or ticked.
 */
vi.mock("server-only", () => ({}));
vi.mock("convex/nextjs", () => ({ fetchQuery: vi.fn(), fetchAction: vi.fn(), fetchMutation: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

const { getSystemPrompt } = await import("../system-prompt");
const { serializePageContext } = await import("../page-context");
const { pageForAssistant } = await import("../pageForAssistant");
const { createTools } = await import("@/app/api/chat/create-tools");

/** What a tab opened before this rule still sends from the Cases page. */
const OLD_TAB = {
  path: "/cases?search=Zanzibarova",
  pageType: "cases_list" as const,
  timestamp: 1,
  filters: { searchText: "Zanzibarova", status: "stage-picked", progressStatus: "progress-picked", favoritesOnly: true },
  visibleCaseIds: ["showing-1", "showing-2"],
  selectedCaseIds: ["ticked-1"],
  pagination: { page: 3, pageSize: 25, totalCount: 7319 },
  currentCaseData: { employerName: "Quillfeather Ltd", beneficiaryIdentifier: "Zanzibarova" },
  addedLater: "Zanzibarova",
};
const UNNAMED = /Zanzibarova|stage-picked|progress-picked|bookmarked only|showing-|ticked-|7319|Quillfeather|cases visible|cases selected/;

describe("the page, as the assistant is told of it", () => {
  it("never leaves the browser with the search words, the filters or the cases listed", () => {
    expect(serializePageContext(OLD_TAB)).toEqual({ path: "/cases", pageType: "cases_list", timestamp: 1 });
  });

  it("never puts them in the prompt, whatever the browser sent", () => {
    const prompt = getSystemPrompt({ pageContext: OLD_TAB });
    expect(prompt).toContain("- Path: /cases");
    expect(prompt).not.toMatch(UNNAMED);
  });

  it("never hands them over when the assistant asks what's on the page", async () => {
    const tools = createTools("token", null, undefined, "confirm", OLD_TAB as never);
    const answer = await (tools.getPageContext as unknown as { execute: (i: object, o: object) => Promise<object> }).execute({ includeVisibleCaseData: true }, {});
    expect(answer).toEqual({ success: true, pageContext: { path: "/cases", pageType: "cases_list", timestamp: 1 } });
  });

  it("still names the case whose page is open", () => {
    const open = { path: "/cases/k57", pageType: "case_detail" as const, timestamp: 1, currentCaseId: "k57" };
    expect(serializePageContext(open)).toEqual(open);
    expect(getSystemPrompt({ pageContext: open })).toContain("**Viewing case ID**: k57");
    expect(pageForAssistant(undefined)).toBeUndefined();
  });

  it("tells the assistant to ask which cases are meant, since it can't see the ticks", () => {
    const prompt = getSystemPrompt();
    expect(prompt).toContain("You can't see which cases are showing or ticked");
    expect(prompt).not.toContain("selectedCaseIds");
  });
});
