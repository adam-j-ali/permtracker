// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useCaseInquiries } from "../useCaseInquiries";

/**
 * A saved case's pending USCIS steps, each answered from its posted row: one read per row, the receipt dates never
 * sent, a failed read said as one, and a case with nothing pending asks nothing.
 */

const POSTED = {
  ok: true,
  published: "2026-12-09",
  posted: true,
  rows: [{ office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" }],
};

const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body }) as unknown as Response;

describe("useCaseInquiries", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T17:00:00Z"));
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reads each step's row by its form, category and office, never its receipt date, and answers it", async () => {
    // Arrange
    fetchMock.mockImplementation(async (url: string) => answer(url.includes("form=I-485") ? POSTED : { ...POSTED, rows: [] }));
    const c = { ebCategory: "EB-2", i140ApprovalDate: "2025-01-01", i485FilingDate: "2024-11-01", i485FieldOffice: "HAR" };
    // Act
    const { result } = renderHook(() => useCaseInquiries(c));
    // Assert
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0]).toMatchObject({ step: "i485", kind: "answer", answer: { kind: "now" } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/uscis-inquiry?form=I-485&category=131A&office=FOD");
    expect(String(fetchMock.mock.calls[0]![0])).not.toContain("2024");
  });

  it("says the cutoff couldn't be read when the route fails", async () => {
    fetchMock.mockResolvedValue(answer({ ok: false, message: "down" }, 503));
    const { result } = renderHook(() => useCaseInquiries({ ebCategory: "EB-2", i485FilingDate: "2024-11-01", i485FieldOffice: "HAR" }));
    await waitFor(() => expect(result.current).toEqual([{ step: "i485", form: "I-485", kind: "unreadable" }]));
  });

  it("asks nothing for a decided step or no case", () => {
    renderHook(() => useCaseInquiries({ ebCategory: "EB-2", i140FilingDate: "2026-02-08", i140ApprovalDate: "2026-05-01" }));
    renderHook(() => useCaseInquiries(null));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
