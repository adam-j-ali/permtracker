import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

const calls: string[] = [];
let refuse: string | null = null;
vi.mock("convex/react", () => ({
  useMutation: (fn: Parameters<typeof getFunctionName>[0]) => async (args: { caseId?: string; id?: string }) => {
    const id = args.caseId ?? args.id;
    if (id === refuse) throw new Error("refused");
    calls.push(`${getFunctionName(fn)} ${id}`);
    return `back-${id}`;
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

import { useCaseDeletedToast } from "../useCaseDeletedToast";

const undo = (ids: string[], by?: string[]) => {
  const { result } = renderHook(() => useCaseDeletedToast());
  result.current(ids as never, by ? { title: "Import complete: 2 replaced", by: by as never } : undefined);
  toast.success.mock.calls[0]![1].action.onClick();
};

describe("the Undo after a delete", () => {
  beforeEach(() => {
    calls.length = 0;
    refuse = null;
    vi.clearAllMocks();
  });

  it("only brings cases back after a plain delete", async () => {
    undo(["a", "b"]);
    await waitFor(() => expect(calls).toEqual(["caseRestore:undoDelete a", "caseRestore:undoDelete b"]));
  });

  it("takes an imported copy away only once the case it replaced is back", async () => {
    refuse = "b";
    undo(["a", "b"], ["newA", "newB"]);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(calls).toEqual(["caseRestore:undoDelete a", "cases:remove newA"]);
  });
});
