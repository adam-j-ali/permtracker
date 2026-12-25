import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { RelatedEmployers } from "../RelatedEmployers";

it("links each company to its own page with its own count, and is nothing without a group", () => {
  const { container, rerender } = render(<RelatedEmployers related={null} />);
  expect(container).toBeEmptyDOMElement();
  rerender(
    <RelatedEmployers
      related={{ group: "Meta", employers: [{ slug: "whatsapp-inc", name: "WHATSAPP INC.", perm: 5, lca: 0, pwd: 0 }] }}
    />,
  );
  expect(screen.getByRole("link", { name: /^WHATSAPP INC\./ })).toHaveAttribute("href", "/perm-employers/whatsapp-inc");
  expect(container.textContent).toContain("WHATSAPP INC. 5 PERM applications decided since FY2024");
});
