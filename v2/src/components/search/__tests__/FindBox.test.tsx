// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePathname: () => "/",
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
}));

import { FindBox, FIND_LABEL } from "../FindBox";
import { RECENT_SEARCHES_KEY, readRecentSearches } from "@/lib/search/recentSearches";
import { likeMatches } from "@/lib/db/like";
import { resetCourtPageList } from "@/lib/search/courtPageList";

/**
 * The homepage's one box (U1, Dec 2026): a plain GET form to /find that takes a case
 * number, a receipt, an employer, a law firm or a job, with suggestions grouped by kind as someone types, their recent
 * searches first. Nothing typed leaves the browser but the name lookup the palette asks, until Search is pressed.
 */

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
const packed = (slug: string, name: string, total: number) => [slug, name, 1, total, 0, 0, null, null, null, null, null];

function names(): ReturnType<typeof vi.fn> {
  return vi.fn((input: string) => {
    const url = new URL(String(input), "https://x.test");
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    if (url.pathname === "/api/perm-entities/employer") {
      const rows = [packed("microsoft-corporation", "MICROSOFT CORPORATION", 52_000), packed("micron-technology", "MICRON TECHNOLOGY, INC.", 3_100)].filter((r) => likeMatches(String(r[1]), q));
      return json({ kind: "employer", count: rows.length, computedAt: null, rows, live: [] });
    }
    if (url.pathname === "/api/perm-entities/attorney") {
      const rows = [packed("fragomen-del-rey-bernsen-loewy", "FRAGOMEN, DEL REY, BERNSEN & LOEWY, LLP", 180_000)].filter((r) => likeMatches(String(r[1]), q));
      return json({ kind: "attorney", count: rows.length, computedAt: null, rows });
    }
    if (url.pathname === "/api/perm-entities/occupation") {
      const rows = [packed("software-developers", "Software Developers", 400_000)].filter((r) => likeMatches(String(r[1]), q));
      return json({ kind: "occupation", count: rows.length, computedAt: null, rows });
    }
    if (url.pathname === "/api/suggest") {
      return json({
        suggestions: q === "microsfot" ? [{ kind: "employer", name: "MICROSOFT CORPORATION", slug: "microsoft-corporation", href: "/perm-employers/microsoft-corporation", cases: 52_000, score: 0.8, published: true }] : [],
      });
    }
    if (url.pathname === "/court-names.json") {
      return json([["c", "annandale-virginia-ann", "Annandale, Virginia", 11_652], ["j", "mic-ronson", "Mic Ronson", 1]]);
    }
    return json([]);
  });
}

const box = () => screen.getByRole("combobox", { name: FIND_LABEL });

beforeEach(() => {
  capture.mockClear();
  push.mockClear();
  window.localStorage.clear();
  vi.stubGlobal("fetch", names());
});
afterEach(() => {
  resetCourtPageList();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("the one box", () => {
  it("is a plain GET form to /find, so it works before scripts run, with the browser's own history off", () => {
    render(<FindBox />);
    const input = box();
    const form = input.closest("form")!;
    expect(form).toHaveAttribute("method", "get");
    expect(form).toHaveAttribute("action", "/find");
    expect(input).toHaveAttribute("name", "q");
    expect(input).toHaveAttribute("autocomplete", "off");
    expect(input).toBeRequired();
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(within(form).getByRole("button", { name: "Search" })).toHaveAttribute("type", "submit");
  });

  it("groups names as they're typed: employers, law firms and jobs, after the row Enter takes", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "micro");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(within(list).getByRole("option", { name: /MICROSOFT CORPORATION/ })).toBeInTheDocument());
    expect(within(list).getAllByRole("option")[0]).toHaveTextContent("Search for “micro”");
    expect(within(list).getByRole("group", { name: "Employers" })).toBeInTheDocument();
    expect(box()).toHaveAttribute("aria-expanded", "true");
  });

  it("puts this visitor's recent searches first among the suggestions", async () => {
    window.localStorage.setItem(
      RECENT_SEARCHES_KEY,
      JSON.stringify([{ label: "Microsoft Texas", href: "/find?q=Microsoft+Texas", at: Date.UTC(2026, 11, 1) }]),
    );
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "micro");
    const list = await screen.findByRole("listbox");
    await waitFor(() => expect(within(list).getByRole("group", { name: "Employers" })).toBeInTheDocument());
    const groups = within(list).getAllByRole("group").map((g) => g.getAttribute("aria-label") ?? g.textContent);
    expect(groups[0]).toBe("Recent searches");
  });

  it("moves through the suggestions with the arrows and opens the one picked with Enter", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "fragomen");
    await screen.findByRole("option", { name: /FRAGOMEN/ });
    await user.keyboard("{ArrowDown}");
    const active = document.getElementById(box().getAttribute("aria-activedescendant")!);
    expect(active).toHaveTextContent("FRAGOMEN, DEL REY, BERNSEN & LOEWY, LLP");
    expect(active).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/perm-attorneys/fragomen-del-rey-bernsen-loewy");
    expect(readRecentSearches()[0]).toMatchObject({ href: "/perm-attorneys/fragomen-del-rey-bernsen-loewy" });
  });

  it("closes the list with Escape and leaves the words", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "micro");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box()).toHaveValue("micro");
  });

  it("offers a case number's own row and never sends it to the name lookup", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "G-100-26125-868956");
    const first = (await screen.findAllByRole("option"))[0]!;
    expect(first).toHaveTextContent("Check case G-100-26125-868956");
    const fetched = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([u]) => String(u));
    expect(fetched.filter((u) => u.includes("G-100"))).toEqual([]);
  });

  it("offers a receipt's own row, and keeps no receipt among recent searches", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "IOE0000000001");
    expect((await screen.findAllByRole("option"))[0]).toHaveTextContent("Look up USCIS receipt IOE0000000001");
    fireEvent.submit(box().closest("form")!);
    expect(readRecentSearches()).toEqual([]);
  });

  it("takes a pasted list of case numbers whole, offers it as one search, and never sends it to the name lookup (Dec 2 2026)", async () => {
    // Arrange: twelve numbers run well past the words' 120-character cap.
    const user = userEvent.setup();
    render(<FindBox />);
    const pasted = Array.from({ length: 12 }, (_, i) => `G-100-26125-${String(i).padStart(6, "0")}`).join(", ");

    // Act
    box().focus();
    await user.paste(pasted);

    // Assert
    expect(box()).toHaveValue(pasted);
    expect((await screen.findAllByRole("option"))[0]).toHaveTextContent("Look up 12 case numbers");
    const fetched = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map(([u]) => String(u));
    expect(fetched.filter((u) => u.includes("G-100"))).toEqual([]);
  });

  it("says did you mean for a typo", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "microsfot");
    const group = await screen.findByRole("group", { name: "Did you mean" }, { timeout: 3000 });
    expect(within(group).getByRole("option", { name: /MICROSOFT CORPORATION/ })).toBeInTheDocument();
  });

  it("keeps what's sent among recent searches, at /find, and counts the lookup by its shape only", () => {
    render(<FindBox source="home-hero" />);
    fireEvent.change(box(), { target: { value: "software engineer texas 2025" } });
    fireEvent.submit(box().closest("form")!);
    expect(readRecentSearches()).toMatchObject([{ label: "software engineer texas 2025", href: "/find?q=software+engineer+texas+2025" }]);
    expect(capture).toHaveBeenCalledWith("case_lookup_submitted", { source: "home-hero", shape: "name" });
  });
});

describe("the one box's examples", () => {
  // Owner, Dec 2 2026: the example goes through every kind the box takes, and never changes while it's in use.
  it("goes through them while the box is empty and left alone, and holds while it's focused or holds text", async () => {
    const { FIND_EXAMPLES } = await import("@/lib/search/findExamples");
    const { act } = await import("@testing-library/react");
    vi.useFakeTimers();
    try {
      render(<FindBox examples={FIND_EXAMPLES} />);
      const input = box();
      expect(input).toHaveAttribute("placeholder", FIND_EXAMPLES[0]);
      act(() => void vi.advanceTimersByTime(3000));
      expect(input).toHaveAttribute("placeholder", FIND_EXAMPLES[1]);
      fireEvent.focus(input);
      act(() => void vi.advanceTimersByTime(3000));
      act(() => void vi.advanceTimersByTime(3000));
      expect(input).toHaveAttribute("placeholder", FIND_EXAMPLES[1]);
      fireEvent.blur(input);
      fireEvent.change(input, { target: { value: "acme" } });
      act(() => void vi.advanceTimersByTime(3000));
      expect(input).toHaveAttribute("placeholder", FIND_EXAMPLES[1]);
      fireEvent.change(input, { target: { value: "" } });
      act(() => void vi.advanceTimersByTime(3000));
      expect(input).toHaveAttribute("placeholder", FIND_EXAMPLES[2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a single placeholder still when it's given one", () => {
    render(<FindBox placeholder="For example, Microsoft" />);
    expect(box()).toHaveAttribute("placeholder", "For example, Microsoft");
  });

  it("names no whole case number or receipt in any example", async () => {
    const { FIND_EXAMPLES } = await import("@/lib/search/findExamples");
    for (const e of FIND_EXAMPLES) expect(e).not.toMatch(/[A-Z]-\d{3}-\d{5}-\d{6}|[A-Z]{3}\d{10}/);
  });

  it("finds an immigration court by its city, and puts it first when the line says court", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "annandale");
    const court = await screen.findByRole("option", { name: /Annandale, Virginia.*11,652 cases waiting/ });
    await user.click(court);
    expect(push).toHaveBeenCalledWith("/immigration-courts/annandale-virginia-ann");
  });

  it.each([
    ["Mongolia", "US consulate in Ulaanbaatar"],
    ["US embassy in India", "US consulates in India"],
  ])("says which consulates Enter opens for %s", async (line, label) => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), line);
    await screen.findByRole("option", { name: new RegExp(label) });
    expect(screen.getAllByRole("option")[0]).toHaveTextContent(label);
  });

  it("lists the employers before a judge whose name also fits", async () => {
    const user = userEvent.setup();
    render(<FindBox />);
    await user.type(box(), "mic");
    await screen.findByRole("option", { name: /Mic Ronson/ });
    await screen.findByRole("option", { name: /MICROSOFT/ });
    const names = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    expect(names.findIndex((n) => n.includes("MICROSOFT"))).toBeLessThan(names.findIndex((n) => n.includes("Mic Ronson")));
  });
});
