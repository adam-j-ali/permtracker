import { describe, expect, it } from "vitest";

import { rememberedReceipt, rememberReceipt } from "@/lib/yourReceipt";

describe("the reader's own receipt number", () => {
  it("is held for the list to mark, and never written to the browser's storage", () => {
    rememberReceipt("ioe 00000-00030");
    expect(rememberedReceipt()).toBe("IOE0000000030");
    expect(window.sessionStorage.length + window.localStorage.length).toBe(0);
  });

  it("is forgotten when something else is looked up", () => {
    rememberReceipt("IOE0000000030");
    rememberReceipt("IOE00000");
    expect(rememberedReceipt()).toBeNull();
  });
});
