/**
 * A signed-in person's own numbers in the public case box: listed first, above the recent searches, and a tap puts
 * the number in the box and sends the box's form. Signed out, nothing is asked for and nothing changes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { OwnLineLinks, OwnLines } from "@/components/search/OwnLines";
import { OwnNumberLinks } from "@/components/search/OwnNumberLinks";
import { SearchPalette } from "@/components/search/SearchPalette";
import { CaseLookupForm } from "@/components/tools/CaseLookupForm";
import { CaseNumberField } from "@/components/tools/CaseNumberField";
import { RECENT_SEARCHES_KEY } from "@/lib/search/recentSearches";
import { OWN_NUMBERS_PATH, SIGNED_IN_MARK, forgetSignedIn } from "@/lib/search/ownNumbers";

const OWN = "G-100-23213-123456";

const answer = {
  cases: [{ number: OWN, label: "PERM, Acme Robotics" }],
  receipts: [{ number: "LIN7490000001", label: "I-140, Acme Robotics" }],
  lines: [],
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  forgetSignedIn();
  window.localStorage.clear();
  window.localStorage.setItem(
    RECENT_SEARCHES_KEY,
    JSON.stringify([{ label: "Globex", href: "/perm-employers?q=Globex#all", at: Date.UTC(2026, 11, 1) }]),
  );
  fetchMock = vi.fn(async () => new Response(JSON.stringify(answer), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  forgetSignedIn();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

/** Every number the box's form sends, with the browser's own navigation held back. */
function sentFrom(box: HTMLElement): string[] {
  const sent: string[] = [];
  box.closest("form")!.addEventListener("submit", (e) => {
    e.preventDefault();
    sent.push(String(new FormData(e.currentTarget as HTMLFormElement).get("case")));
  });
  return sent;
}

describe("the case box, signed in", () => {
  it("lists the person's own case numbers first, and a tap fills the box and looks it up", async () => {
    window.localStorage.setItem(SIGNED_IN_MARK, "1");
    const user = userEvent.setup();
    render(<CaseLookupForm />);
    const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Your PERM case number" });
    const sent = sentFrom(box);

    await user.click(box);

    const own = await screen.findByRole("list", { name: "Your cases" });
    const recent = screen.getByRole("list", { name: "Recent searches" });
    // Own numbers come before the recent searches, in the page's order and the arrows'.
    expect(own.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const row = within(own).getByRole("link", { name: /G-100-23213-123456/ });
    expect(row).toHaveTextContent("PERM, Acme Robotics");
    expect(row).toHaveAttribute("href", `/perm-case-status?case=${OWN}`);
    // Only the case box's own kind: no receipts here.
    expect(within(own).queryByText("LIN7490000001")).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(OWN_NUMBERS_PATH, expect.anything());

    await user.click(row);

    expect(box.value).toBe(OWN);
    expect(sent).toEqual([OWN]);
  });
});

describe("the estimator's case number box, signed in", () => {
  it("offers only PERM numbers, and a tap fills the box and reads the month", async () => {
    fetchMock.mockImplementation(async () =>
      new Response(
        JSON.stringify({ ...answer, cases: [...answer.cases, { number: "P-100-23213-654321", label: "Wage request" }] }),
        { status: 200 },
      ),
    );
    window.localStorage.setItem(SIGNED_IN_MARK, "1");
    const user = userEvent.setup();
    const onDecode = vi.fn();
    render(<CaseNumberField onDecode={onDecode} />);
    const box = screen.getByRole<HTMLInputElement>("textbox", { name: "Or paste your case number" });

    await user.click(box);
    const own = await screen.findByRole("list", { name: "Your cases" });
    expect(within(own).queryByText("P-100-23213-654321")).toBeNull();
    await user.click(within(own).getByRole("link", { name: /G-100-23213-123456/ }));

    expect(box.value).toBe(OWN);
    expect(onDecode).toHaveBeenCalledWith(expect.objectContaining({ filingMonth: "2023-08" }));
  });
});

describe("the header's search, signed in", () => {
  it("lists the person's own numbers first, marked private, and keeps none as a recent search", async () => {
    window.localStorage.setItem(SIGNED_IN_MARK, "1");
    render(<SearchPalette open onOpenChange={() => {}} />);

    const row = await screen.findByRole("option", { name: /G-100-23213-123456/ });
    expect(row.querySelector("[data-private]")).not.toBeNull();
    expect(screen.getAllByRole("option")[0]).toBe(row);
    await userEvent.setup().click(row);
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).not.toContain(OWN);
  });
});

describe("the case box, signed out", () => {
  it("asks for nothing and offers only the recent searches", async () => {
    const user = userEvent.setup();
    render(<CaseLookupForm />);
    const box = screen.getByRole("textbox", { name: "Your PERM case number" });

    await user.hover(box);
    await user.click(box);

    expect(await screen.findByRole("list", { name: "Recent searches" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("list", { name: "Your cases" })).toBeNull());
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the lookup pages' own numbers", () => {
  it("opens with the person's numbers one tap away, and looks nothing up by itself", async () => {
    window.localStorage.setItem(SIGNED_IN_MARK, "1");
    render(<OwnNumberLinks own="cases" hash="#watch" />);
    const link = await screen.findByRole("link", { name: new RegExp(OWN) });
    expect(link).toHaveAttribute("href", `/perm-case-status?case=${OWN}#watch`);
    expect(link.querySelector("[data-private]")).not.toBeNull();
    expect(screen.queryByText("LIN7490000001")).toBeNull();
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([OWN_NUMBERS_PATH]);
  });

  it("asks for nothing and draws nothing signed out", () => {
    const { container } = render(<OwnNumberLinks own="all" />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("what analytics reads of an own row", () => {
  // A click's text is kept on public pages: every row that prints the person's own number or label is unread.
  const unread = (el: HTMLElement) => expect(el.closest(".ph-no-capture")).not.toBeNull();

  it("reads nothing of a row in the case box, the header search or the links under a box", async () => {
    window.localStorage.setItem(SIGNED_IN_MARK, "1");
    const user = userEvent.setup();
    const box = render(<CaseLookupForm />);
    await user.click(screen.getByRole("textbox", { name: "Your PERM case number" }));
    unread(within(await screen.findByRole("list", { name: "Your cases" })).getByRole("link", { name: /G-100/ }));
    box.unmount();

    const palette = render(<SearchPalette open onOpenChange={() => {}} />);
    unread(await screen.findByRole("option", { name: /G-100/ }));
    palette.unmount();

    render(<OwnNumberLinks own="cases" />);
    unread(await screen.findByRole("link", { name: /G-100/ }));
  });

  it("reads nothing of a row for the person's own bulletin line", async () => {
    window.localStorage.setItem(SIGNED_IN_MARK, "1");
    const line = { category: "EB2", country: "india", priorityDate: "2021-03-03", label: "Acme Robotics" };
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ...answer, lines: [line] }), { status: 200 }));
    render(
      <>
        <OwnLines onPick={() => {}} />
        <OwnLineLinks />
      </>,
    );
    unread(await screen.findByRole("button", { name: /Acme Robotics/ }));
    unread(screen.getByRole("link", { name: /Acme Robotics/ }));
  });
});
