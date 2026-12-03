import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BlockLinkList } from "../BlockLinkList";

/**
 * The receipt blocks page's long lists, drawn from pairs of strings so each row travels once (Dec 3 2026: drawn on the
 * server, 964 rows went into the page twice and passed its 1.5 MB budget). Every link stays in the HTML for the pager.
 */
describe("BlockLinkList", () => {
  it("draws every block as a link to its page, with its words beside it", () => {
    const { container } = render(
      <BlockLinkList id="blocks" rows={[["IOE09119", "2,013 cases, I-485 41% approved"], ["IOE09120", "12 cases, I-765 8% approved"]]} />,
    );
    const links = [...container.querySelectorAll("#blocks > li a.blk-row")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/uscis-receipt-blocks/IOE09119", "/uscis-receipt-blocks/IOE09120"]);
    expect(links[0]!.textContent).toBe("IOE09119 2,013 cases, I-485 41% approved");
    expect(container.querySelector(".blk-meta")).toBeTruthy();
  });

  it("puts the words on the right for the paper blocks, and keeps a form name whole", () => {
    const { container } = render(<BlockLinkList id="paper" metaRight rows={[["EAC359021", "Vermont, 40 cases checked"]]} />);
    expect(container.querySelector(".blk-meta-r")?.textContent).toBe("Vermont, 40 cases checked");
    const { container: c2 } = render(<BlockLinkList id="b" rows={[["IOE09001", "3 cases, I-485 0% approved"]]} />);
    expect(c2.querySelector(".blk-meta")?.innerHTML).toMatch(/I-485/);
  });
});
