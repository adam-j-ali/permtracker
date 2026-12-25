import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const chosen = vi.fn();
const choose = vi.fn();
const error = vi.fn();
vi.mock("@/lib/quietPush", () => ({ quietPushChosen: () => chosen(), chooseQuietPush: (v: boolean) => choose(v) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: (m: string) => error(m) } }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

import { QuietPushRow } from "../QuietPushRow";

beforeEach(() => {
  chosen.mockReset().mockResolvedValue(false);
  choose.mockReset().mockResolvedValue(undefined);
  error.mockReset();
});
const ready = async () => {
  render(<QuietPushRow />);
  const toggle = screen.getByRole("switch", { name: "Keep case details off the lock screen" });
  await waitFor(() => expect(toggle).toBeEnabled());
  return toggle;
};

it("starts off, turns on, and says what stays out", async () => {
  const toggle = await ready();
  expect(toggle).not.toBeChecked();
  expect(toggle).toHaveAccessibleDescription(/Case numbers, names and statuses stay out until you open one\./);
  await userEvent.click(toggle);
  expect(choose).toHaveBeenCalledWith(true);
  await waitFor(() => expect(toggle).toBeChecked());
});

it("shows the choice this device already made", async () => {
  chosen.mockResolvedValue(true);
  const toggle = await ready();
  await waitFor(() => expect(toggle).toBeChecked());
});

it("stays where it was when the choice doesn't save", async () => {
  choose.mockRejectedValue(new Error("full"));
  const toggle = await ready();
  await userEvent.click(toggle);
  await waitFor(() => expect(error).toHaveBeenCalled());
  expect(toggle).not.toBeChecked();
});
