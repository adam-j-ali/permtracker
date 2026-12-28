import { beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.fn();
const visits = vi.fn();
vi.mock("@convex-dev/auth/nextjs/server", () => ({ isAuthenticatedNextjs: async () => true }));
vi.mock("@/lib/db/uscisSample", () => ({ getReceiptLastStatus: () => seen(), getReceiptVisits: () => visits() }));

import { GET } from "../route";

const ask = async () => (await GET(new Request("http://localhost/api/my-road/receipt?r=IOE0000000021"))).json();
const RECEIVED = { status: "Case Was Received and A Receipt Notice Was Sent", grp: "waiting", firstSeen: "2026-11-27", lastSeen: "2026-12-10" };

describe("the days a receipt fills on someone's road", () => {
  beforeEach(() => {
    seen.mockResolvedValue({ form: "I-485", grp: "waiting", status: "Interview Was Scheduled", checked_on: "2026-12-20", since_on: "2026-12-11", usc_on: "2026-12-09", month: "2025-06" });
  });

  it("are USCIS's own, never the days we first looked", async () => {
    visits.mockResolvedValue({
      source: "history",
      visits: [{ ...RECEIVED, uscOn: "2025-06-03" }, { status: "Interview Was Scheduled", grp: "waiting", firstSeen: "2026-12-11", lastSeen: "2026-12-20", uscOn: "2026-12-09" }],
    });
    expect(await ask()).toMatchObject({ receivedOn: "2025-06-03", statusOn: "2026-12-09" });
  });

  it("stay empty when USCIS's words gave none", async () => {
    seen.mockResolvedValue({ form: "I-485", grp: "waiting", status: RECEIVED.status, checked_on: "2026-12-20", since_on: "2026-11-27", usc_on: null });
    visits.mockResolvedValue({ source: "history", visits: [{ ...RECEIVED, uscOn: null }] });
    expect(await ask()).toMatchObject({ receivedOn: null, statusOn: null });
  });
});
