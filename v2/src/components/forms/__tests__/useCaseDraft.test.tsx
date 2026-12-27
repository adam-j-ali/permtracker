import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftKey } from "@/lib/forms/caseDraft";

const on = vi.hoisted(() => ({ open: true }));
vi.mock("@/hooks/useCaseDraftsOpen", () => ({ useCaseDraftsOpen: () => on.open }));
vi.mock("convex/react", () => ({ useQuery: (_q: unknown, args: unknown) => (args === "skip" ? undefined : { userId: "user-a" }) }));

import { useCaseDraft } from "../useCaseDraft";

const base = '{"employerName":""}';
const typed = '{"employerName":"Acme"}';
const kept = () => window.sessionStorage.getItem(draftKey(undefined));
const props = { base, json: base, isDirty: false, paused: false };

describe("useCaseDraft", () => {
  beforeEach(() => {
    on.open = true;
    window.sessionStorage.clear();
  });
  afterEach(() => window.sessionStorage.clear());

  it("keeps nothing while the switch is off", () => {
    on.open = false;
    const { result, rerender } = renderHook((p) => useCaseDraft(p), { initialProps: props });
    act(() => result.current.touch());
    rerender({ ...props, json: typed, isDirty: true });
    expect(kept()).toBeNull();
  });
  it("keeps what was typed, never what the form worked out alone, and lets go once it's undone", () => {
    const { result, rerender } = renderHook((p) => useCaseDraft(p), { initialProps: props });
    rerender({ ...props, json: '{"worked":"out"}', isDirty: true });
    expect(kept()).toBeNull();
    act(() => result.current.touch());
    rerender({ ...props, json: typed, isDirty: true });
    expect(JSON.parse(kept()!)).toMatchObject({ who: "user-a", base, form: typed });
    rerender(props);
    expect(kept()).toBeNull();
  });
  it("keeps a single change, known as one only a render after it's typed", () => {
    const { result, rerender } = renderHook((p) => useCaseDraft(p), { initialProps: props });
    act(() => result.current.touch());
    rerender({ ...props, json: typed });
    rerender({ ...props, json: typed, isDirty: true });
    expect(JSON.parse(kept()!)).toMatchObject({ form: typed });
  });
  it("doesn't put a saved case's draft back when the save ends", () => {
    const { result, rerender } = renderHook((p) => useCaseDraft(p), { initialProps: props });
    act(() => result.current.touch());
    rerender({ ...props, json: typed, isDirty: true });
    rerender({ ...props, json: typed, isDirty: true, paused: true });
    act(() => result.current.drop());
    rerender({ ...props, json: typed, isDirty: true });
    expect(kept()).toBeNull();
  });
  it("offers an earlier visit's draft and writes nothing over it until it's settled", () => {
    window.sessionStorage.setItem(draftKey(undefined), JSON.stringify({ who: "user-a", at: Date.now(), base, form: typed }));
    const { result, rerender } = renderHook((p) => useCaseDraft(p), { initialProps: props });
    expect(result.current.offer?.form).toBe(typed);
    act(() => result.current.touch());
    rerender({ ...props, json: '{"employerName":"Beta"}', isDirty: true });
    expect(JSON.parse(kept()!).form).toBe(typed);
    act(() => result.current.settle());
    expect(JSON.parse(kept()!).form).toContain("Beta");
  });
});
