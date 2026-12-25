import { beforeEach, describe, expect, it, vi } from "vitest";

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ captureException }));

import { onRequestError } from "@/instrumentation";

const REQUEST = { method: "GET", path: "/uscis-processing-times/i-130", headers: {} };
const ROUTE = { routerKind: "App Router", routePath: "/uscis-processing-times/[form]", routeType: "render" };

/** A page that fails to redraw after a refresh still answers, with its old copy, so the report is the only sign. */
describe("a failed redraw is reported by name", () => {
  beforeEach(() => {
    captureException.mockClear();
  });

  it("sends an error of its own, titled in words, since the first one is usually sent already", async () => {
    await onRequestError(new Error("no database"), REQUEST, { ...ROUTE, revalidateReason: "on-demand" });
    const [kept, about] = captureException.mock.calls[1]!;
    expect(`${kept.name}: ${kept.message}`).toBe(`PageKeptOldCopy: A stored page failed to redraw and kept its old copy: ${ROUTE.routePath}`);
    expect(about.tags).toMatchObject({ redraw: "on-demand", routePath: ROUTE.routePath });
  });

  it("sends only the error when a person was waiting for the page", async () => {
    await onRequestError(new Error("no database"), REQUEST, ROUTE);
    expect(captureException).toHaveBeenCalledTimes(1);
  });
});
