import { beforeEach, describe, expect, it, vi } from "vitest";

const { captureException, captureMessage } = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ captureException, captureMessage }));

import { onRequestError } from "@/instrumentation";

const REQUEST = { method: "GET", path: "/uscis-processing-times/i-130", headers: {} };
const ROUTE = { routerKind: "App Router", routePath: "/uscis-processing-times/[form]", routeType: "render" };

/** A page that fails to redraw after a refresh still answers, with its old copy, so the report is the only sign. */
describe("a failed redraw is reported by name", () => {
  beforeEach(() => {
    captureException.mockClear();
    captureMessage.mockClear();
  });

  it("sends a message of its own, since the error itself is usually sent already", async () => {
    await onRequestError(new Error("no database"), REQUEST, { ...ROUTE, revalidateReason: "on-demand" });
    expect(captureMessage.mock.calls[0]![1].tags).toMatchObject({ redraw: "on-demand", routePath: ROUTE.routePath });
  });

  it("sends only the error when a person was waiting for the page", async () => {
    await onRequestError(new Error("no database"), REQUEST, ROUTE);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureMessage).not.toHaveBeenCalled();
  });
});
