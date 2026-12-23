import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PostStatusNote } from "../PostStatusNote";

// A consulate State says isn't holding immigrant visa interviews gets a caution with State's page and NVC's form;
// one that is, gets nothing (src/lib/consular/postStatus.ts).
describe("PostStatusNote", () => {
  it("names a closed post, where its cases go, and the transfer form, on a person's own case", () => {
    render(<PostStatusNote slug="kabul" forCase />);
    const note = screen.getByRole("note", { name: "Consulate status" });
    expect(note).toHaveTextContent("The US embassy or consulate in Kabul isn't holding immigrant visa interviews now.");
    expect(note).toHaveTextContent("State sends immigrant visa cases from there to Islamabad.");
    expect(note).toHaveTextContent("You may submit an NVC inquiry to request to transfer your case to another post.");
    expect(screen.getByRole("link", { name: /NVC's Public Inquiry Form/ })).toHaveAttribute("href", expect.stringContaining("ask-nvc.html"));
  });

  it("says NVC moves a case on its own where State says so", () => {
    render(<PostStatusNote slug="moscow" />);
    expect(screen.getByRole("note")).toHaveTextContent("NVC moves a case still waiting there to Warsaw on its own.");
  });

  it("is nothing for a post holding immigrant visa interviews", () => {
    const { container } = render(<PostStatusNote slug="havana" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says since when only once a change was seen, and that a post came off the list", () => {
    const { unmount } = render(<PostStatusNote slug="kabul" />);
    expect(screen.getByRole("note")).not.toHaveTextContent("Since");
    unmount();
    render(<PostStatusNote slug="doha" changes={[{ slug: "doha", on: "2027-02-01", from: "closed", to: "limited" }]} />);
    expect(screen.getByRole("note")).toHaveTextContent("Since about February 1, 2027");
    render(<PostStatusNote slug="havana" changes={[{ slug: "havana", on: "2027-03-01", from: "closed", to: "open" }]} />);
    expect(screen.getByText(/no longer says immigrant visa interviews are suspended here\. Since about March 1, 2027/)).toBeInTheDocument();
  });
});
