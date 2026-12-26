import { beforeEach, describe, expect, it, vi } from "vitest";

const { isAdminSession, getGoogleDays } = vi.hoisted(() => ({
  isAdminSession: vi.fn<() => Promise<boolean>>(),
  getGoogleDays: vi.fn(async () => [{ day: "2026-12-20", clicks: 5, shown: 90 }]),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/uscis/sandboxSession", () => ({ isAdminSession }));
vi.mock("@/lib/db/googleDays", () => ({ getGoogleDays }));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: async () => null }));
vi.mock("../AdminDashboardClient", () => ({ default: () => null }));

import * as page from "../page";

describe("the admin page's data", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is never stored, and holds no Google figures for anyone but the admin", async () => {
    expect(page.dynamic).toBe("force-dynamic");
    isAdminSession.mockResolvedValue(false);
    expect((await page.default()).props.google).toEqual([]);
    expect(getGoogleDays).not.toHaveBeenCalled();
  });

  it("gives the admin the days", async () => {
    isAdminSession.mockResolvedValue(true);
    expect((await page.default()).props.google).toHaveLength(1);
  });
});
