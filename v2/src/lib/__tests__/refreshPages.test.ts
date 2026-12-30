import "next/dist/server/node-environment-baseline";
import { revalidatePath } from "next/cache";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { describe, expect, it } from "vitest";

import { refreshPage } from "../refreshPages";

/** What a route's refreshes ask the page store for: each tag, and whether the kept page may still be shown. */
function asked(refresh: () => void): { tag: string; gentle: boolean }[] {
  const store = { route: "/api/revalidate-sweep", incrementalCache: {}, cacheLifeProfiles: {} } as never;
  workAsyncStorage.run(store, refresh);
  const { pendingRevalidatedTags } = store as { pendingRevalidatedTags: { tag: string; profile?: unknown }[] };
  return pendingRevalidatedTags.map(({ tag, profile }) => ({ tag, gentle: Boolean(profile) }));
}

describe("refreshPage", () => {
  it.each([
    ["/perm-queue", undefined],
    ["/", undefined],
    ["/(site)/(public)/uscis-receipt-blocks/[prefix]", "page" as const],
  ])("names %s as revalidatePath does, and keeps the page to show", (path, type) => {
    const theirs = asked(() => revalidatePath(path, type));
    const ours = asked(() => refreshPage(path, { file: type === "page" }));
    expect(ours).toEqual(theirs.map(({ tag }) => ({ tag, gentle: true })));
    expect(theirs.every(({ gentle }) => !gentle)).toBe(true);
  });
});
