import { afterEach, describe, expect, it } from "vitest";
import { DRAFT_LASTS_MS, draftFor, draftKey, dropAllDrafts, keepDraft, type CaseDraft } from "../caseDraft";

const key = draftKey(undefined);
const draft: CaseDraft = { who: "user-a", at: 1_000, base: '{"employerName":""}', form: '{"employerName":"Acme"}' };
const kept = () => window.sessionStorage.getItem(key);

describe("a half-entered case", () => {
  afterEach(() => window.sessionStorage.clear());

  it("comes back to the account that typed it, over the same starting values", () => {
    keepDraft(key, draft);
    expect(draftFor(key, "user-a", draft.base, 2_000)).toEqual(draft);
    expect(window.localStorage.getItem(key)).toBeNull();
  });
  it("is never shown to another account, and is gone once one looks", () => {
    keepDraft(key, draft);
    expect(draftFor(key, "user-b", draft.base, 2_000)).toBeNull();
    expect(kept()).toBeNull();
  });
  it("lasts a day", () => {
    keepDraft(key, draft);
    expect(draftFor(key, "user-a", draft.base, 1_000 + DRAFT_LASTS_MS)).toBeNull();
    expect(kept()).toBeNull();
  });
  it("isn't offered over a case that changed since", () => {
    keepDraft(key, draft);
    expect(draftFor(key, "user-a", '{"employerName":"Beta"}', 2_000)).toBeNull();
  });
  it("keeps each case's draft apart, and a sign-out by hand takes them all and nothing else", () => {
    keepDraft(key, draft);
    keepDraft(draftKey("case1"), draft);
    window.sessionStorage.setItem("other", "1");
    dropAllDrafts();
    expect(Object.keys(window.sessionStorage)).toEqual(["other"]);
  });
  it("reads a damaged one as none", () => {
    window.sessionStorage.setItem(key, "{oops");
    expect(draftFor(key, "user-a", draft.base, 2_000)).toBeNull();
  });
});
