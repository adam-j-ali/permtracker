import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { exampleCard } from "@/lib/timelinePicture";

/**
 * The picture's buttons: one tap to share it through the phone's share sheet where the browser takes a file, or to
 * save it as a PNG, with the file made before the tap. A browser that can't draw it says so and offers no buttons.
 */
const made = vi.hoisted(() => ({ file: null as File | null }));
vi.mock("@/lib/timelinePictureCanvas", () => ({ pictureFile: vi.fn(async () => made.file) }));
const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));

import { TimelinePictures } from "../TimelinePictures";

const share = vi.fn(async () => undefined);
let clicked: HTMLAnchorElement[] = [];

beforeEach(() => {
  made.file = new File([new Uint8Array([137, 80, 78, 71])], "x.png", { type: "image/png" });
  clicked = [];
  capture.mockClear();
  share.mockClear();
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
  Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
  URL.createObjectURL = vi.fn(() => "blob:picture");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "canShare");
});

describe("TimelinePictures", () => {
  it("shows the picture, named for a screen reader, and shares the file on one tap", async () => {
    render(<TimelinePictures cards={[exampleCard()]} event="timeline_picture_shared" />);
    expect(screen.getByRole("img", { name: /^An example picture of the I-485 timeline/ })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Share picture of the I-485" }));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ files: [made.file], title: "My I-485 timeline" }));
    expect(capture).toHaveBeenCalledWith("timeline_picture_shared", { via: "share-sheet" });
  });

  it("saves the PNG under a name that carries the form and nothing else", async () => {
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => false });
    render(<TimelinePictures cards={[exampleCard()]} />);
    expect(screen.queryByRole("button", { name: "Share picture of the I-485" })).toBeNull();
    const save = await screen.findByRole("button", { name: "Save picture of the I-485" });
    await waitFor(() => expect(save).not.toBeDisabled());
    fireEvent.click(save);
    expect(clicked).toHaveLength(1);
    expect(clicked[0]!.download).toBe("permtracker-i-485-timeline.png");
    expect(clicked[0]!.getAttribute("href")).toBe("blob:picture");
    // No event named, so nothing is recorded: the account reader promises nothing leaves the page.
    expect(capture).not.toHaveBeenCalled();
  });

  it("says so when the browser can't draw the file", async () => {
    made.file = null;
    render(<TimelinePictures cards={[exampleCard()]} />);
    expect(await screen.findByText(/can't make the picture file/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save picture of the I-485" })).toBeNull();
  });
});
