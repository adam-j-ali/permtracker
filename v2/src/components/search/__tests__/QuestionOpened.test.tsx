// @vitest-environment jsdom
/**
 * What opening an answer from a search box counts (question_opened, off until its Privacy Policy text is live): which
 * question on the site's list it was and the box, and never the words, the date, the form or the place typed with it.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
// As it runs once the switch is on.
vi.mock("@/lib/funnelEvents", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/funnelEvents")>();
  return { ...real, trackQuestionOpened: (id: string | undefined, surface: string) => real.trackQuestionOpened(id, surface, true) };
});

import { FindBox } from "../FindBox";
import { SearchPalette } from "../SearchPalette";

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
beforeEach(() => {
  capture.mockClear();
  push.mockClear();
  vi.stubGlobal("fetch", vi.fn((input: string) => {
    const url = String(input);
    if (url.startsWith("/api/perm-entities/")) return json({ kind: "employer", count: 0, computedAt: null, rows: [] });
    return url.startsWith("/api/suggest") ? json({ suggestions: [] }) : json([]);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const opened = () => capture.mock.calls.filter(([name]) => name === "question_opened");

/** The whole line at once: a letter at a time redraws the box sixty times, past the time limit on a slow machine. */
async function paste(user: ReturnType<typeof userEvent.setup>, line: string) {
  await user.click(screen.getByRole("combobox"));
  await user.paste(line);
}

async function openFromHeader(line: string) {
  const user = userEvent.setup();
  render(<SearchPalette open onOpenChange={() => {}} />);
  await paste(user, line);
  await waitFor(() => expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true"));
  await user.keyboard("{Enter}");
  await waitFor(() => expect(push).toHaveBeenCalled());
}

describe("an answer opened from the header's box", () => {
  it("sends the question's id and the box, and nothing else", async () => {
    await openFromHeader("how long does the i-485 take at the hartford field office?");
    expect(push.mock.calls[0]![0]).toContain("/i485-by-field-office/hartford");
    expect(opened()).toEqual([["question_opened", { question: "i485-wait", surface: "header" }]]);
  });

  it("counts nothing for an answer that isn't on the list, or for a page opened by its name", async () => {
    await openFromHeader("anyone approved for a perm filed in april 2026");
    expect(push).toHaveBeenCalledWith("/perm-queue/2026-04");
    expect(opened()).toEqual([]);
  });
});

describe("an answer opened from a page's own box", () => {
  it("sends the id and the page's box when the question is sent, and nothing for a number", async () => {
    const user = userEvent.setup();
    const { container } = render(<FindBox source="home-hero" />);
    container.querySelector("form")!.addEventListener("submit", (e) => e.preventDefault());
    const box = screen.getByRole("combobox");
    await paste(user, "how long does the i-485 take at the hartford field office?");
    await screen.findByText("Answered here");
    fireEvent.submit(container.querySelector("form")!);
    expect(opened()).toEqual([["question_opened", { question: "i485-wait", surface: "home-hero" }]]);

    capture.mockClear();
    await user.clear(box);
    await paste(user, "IOE0000000012");
    fireEvent.submit(container.querySelector("form")!);
    expect(opened()).toEqual([]);
  });
});
