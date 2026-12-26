/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

const isAdminSession = vi.fn<() => Promise<boolean>>();
const getGoogleDays = vi.fn(async () => [{ day: "2026-12-20", clicks: 871, shown: 20_000 }]);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/uscis/sandboxSession", () => ({ isAdminSession }));
vi.mock("@/lib/db/googleDays", () => ({ getGoogleDays }));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: async () => null }));
vi.mock("../AdminDashboardClient", () => ({ default: () => null }));

const page = await import("../page");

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
