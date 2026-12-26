import { beforeEach, describe, expect, it, vi } from "vitest";

const { isAdminSession, getGoogleDays, getGoogleSearch } = vi.hoisted(() => ({
  isAdminSession: vi.fn<() => Promise<boolean>>(),
  getGoogleDays: vi.fn(async () => [{ day: "2026-12-20", clicks: 5, shown: 90 }]),
  getGoogleSearch: vi.fn(async () => ({ week: null, ai: null, links: null })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/uscis/sandboxSession", () => ({ isAdminSession }));
vi.mock("@/lib/db/googleDays", () => ({ getGoogleDays, getGoogleSearch }));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: async () => null }));
vi.mock("../AdminDashboardClient", () => ({ default: () => null }));

import * as page from "../page";

describe("the admin page's data", () => {
  beforeEach(() => vi.clearAllMocks());

  it("is never stored, and holds no Google figures for anyone but the admin", async () => {
    expect(page.dynamic).toBe("force-dynamic");
    isAdminSession.mockResolvedValue(false);
    expect((await page.default()).props).toMatchObject({ google: [], googleSearch: null });
    expect(getGoogleDays).not.toHaveBeenCalled();
    expect(getGoogleSearch).not.toHaveBeenCalled();
  });

  it("gives the admin the days and the searches", async () => {
    isAdminSession.mockResolvedValue(true);
    const { props } = await page.default();
    expect(props.google).toHaveLength(1);
    expect(props.googleSearch).not.toBeNull();
  });
});
