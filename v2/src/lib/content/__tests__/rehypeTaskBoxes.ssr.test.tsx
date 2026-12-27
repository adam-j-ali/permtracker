import { compileMDX } from "next-mdx-remote/rsc";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MDX_OPTIONS } from "../mdxOptions";

/** Each label's box and the words beside it, as the page is served. */
const draw = async (source: string) => {
  const { content } = await compileMDX({ source, options: MDX_OPTIONS });
  const labels = renderToStaticMarkup(content).matchAll(/<label[^>]*><input type="checkbox"([^>]*)\/> <span[^>]*>(.*?)<\/span><\/label>/gs);
  return [...labels].map(([, box, words]) => ({ words: words!.trim(), ticked: box!.includes("checked"), off: box!.includes("disabled") }));
};

describe("a guide's Markdown checklist", () => {
  it("gives a reader boxes that tick, each named by its own words", async () => {
    expect(await draw("- [ ] Signed and dated\n- [x] Every step listed\n")).toEqual([
      { words: "Signed and dated", ticked: false, off: false },
      { words: "Every step listed", ticked: true, off: false },
    ]);
  });

  it("keeps a list inside an item out of that item's label", async () => {
    expect((await draw("- [ ] The notice\n  - [ ] A dated photo\n")).map((box) => box.words)).toEqual(["The notice", "A dated photo"]);
  });
});
