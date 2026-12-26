import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Back from the code step. A fault here throws away a code that's on its way: the phone's Back left the page, and the
 * person had to ask for another.
 */

import { useCodeStepHistory } from "../useCodeStepHistory";

function Page() {
  const [open, setOpen] = useState(false);
  const leave = useCodeStepHistory(open, () => setOpen(false), () => setOpen(true));
  return open ? <button onClick={leave}>Back to the form</button> : <button onClick={() => setOpen(true)}>Send a code</button>;
}

const onCode = () => screen.queryByRole("button", { name: "Back to the form" }) !== null;
/** The browser's own Back or Forward, and the moment it takes to arrive. */
async function go(by: 1 | -1) {
  const arrived = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
  window.history.go(by);
  await act(async () => void (await arrived));
}

beforeEach(() => {
  // What Next writes on every step it makes.
  window.history.pushState({ __NA: true }, "", "/login?next=%2Fcalendar");
});

describe("the code step in the browser's history", () => {
  it("is a step of its own at the same address, so Back returns to the form and Forward to the code box", async () => {
    render(<Page />);
    const before = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: "Send a code" }));
    expect(window.history.length).toBe(before + 1);
    expect(window.location.search).toBe("?next=%2Fcalendar");
    expect(window.history.state).toMatchObject({ __NA: true });
    await go(-1);
    expect(onCode()).toBe(false);
    await go(1);
    expect(onCode()).toBe(true);
  });

  it("goes with the page's own way back, so the next Back leaves the page", async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Send a code" }));
    const back = vi.spyOn(window.history, "back");
    fireEvent.click(screen.getByRole("button", { name: "Back to the form" }));
    expect(onCode()).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(window.history.state).toEqual({ __NA: true }));
  });

  it("stays open for a link to a place on the page, which has no state", () => {
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Send a code" }));
    act(() => void window.dispatchEvent(new PopStateEvent("popstate", { state: null })));
    expect(onCode()).toBe(true);
  });

  it("opens nothing on a visit that asked for no code", async () => {
    const { unmount } = render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Send a code" }));
    unmount();
    await go(-1);
    render(<Page />);
    await go(1);
    expect(onCode()).toBe(false);
  });
});
