import { compileMDX } from "next-mdx-remote/rsc";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MDX_OPTIONS } from "../mdxOptions";

describe("a guide's Markdown checklist", () => {
  it("draws each box as a picture with no form control, so it needs no label and no tap target", async () => {
    const { content } = await compileMDX({ source: "- [ ] Signed and dated\n- [x] Every step listed\n", options: MDX_OPTIONS });
    const html = renderToStaticMarkup(content);
    expect(html).not.toMatch(/<input/);
    expect(html.match(/data-task-box="open"/g)).toHaveLength(1);
    expect(html.match(/data-task-box="checked"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-hidden="true"/);
    expect(html).toContain("Signed and dated");
  });
});
