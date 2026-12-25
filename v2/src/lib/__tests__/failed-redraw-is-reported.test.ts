import { beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.hoisted(() => vi.fn());
vi.mock("@sentry/nextjs", () => ({ captureException }));

import { onRequestError } from "@/instrumentation";

const REQUEST = { method: "GET", path: "/uscis-processing-times/i-130", headers: {} };
const ROUTE = { routerKind: "App Router", routePath: "/uscis-processing-times/[form]", routeType: "render" };

/** A page that fails to redraw after a refresh still answers, with its old copy, so the report is the only sign. */
describe("a failed redraw is reported by name", () => {
  beforeEach(() => captureException.mockClear());

  it("tags a redraw a refresh asked for with its page", async () => {
    await onRequestError(new Error("no database"), REQUEST, { ...ROUTE, revalidateReason: "on-demand" });
    expect(captureException.mock.calls[0]![1].tags).toMatchObject({ redraw: "on-demand", routePath: ROUTE.routePath });
  });

  it("leaves the tag off a page someone was waiting for", async () => {
    await onRequestError(new Error("no database"), REQUEST, ROUTE);
    expect(captureException.mock.calls[0]![1].tags).not.toHaveProperty("redraw");
  });
});
