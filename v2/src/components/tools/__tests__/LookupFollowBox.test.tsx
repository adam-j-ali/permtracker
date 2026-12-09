import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));

const { LookupFollowBox } = await import("../LookupFollowBox");

/**
 * The box every lookup result ends with: the result's own email alert beside "Save it to my road", which starts
 * sign-up on the waiting side with the number carried, or sign-in with it. One lime action: the form's when there is
 * one, else the road's.
 */
afterEach(() => {
  window.localStorage.clear();
  capture.mockReset();
});

const box = () => screen.getByRole("region", { name: /^Keep up with this/ });

describe("the box a lookup result ends with", () => {
  it("offers the email alert and the road side by side, with the number in both road links", () => {
    render(
      <LookupFollowBox kind="perm" email={<p>the case alert form</p>} carried={{ number: "G-100-26059-671463" }} />,
    );
    const b = box();
    expect(within(b).getByRole("heading", { name: "Keep up with this case" })).toBeInTheDocument();
    expect(within(b).getByText("the case alert form")).toBeInTheDocument();
    expect(within(b).getByRole("heading", { name: "Keep it on your green card road" })).toBeInTheDocument();
    const save = within(b).getByRole("link", { name: "Save it to my road" });
    expect(save).toHaveAttribute("href", "/signup?side=waiting&road=G-100-26059-671463");
    expect(within(b).getByRole("link", { name: "Have an account? Sign in" })).toHaveAttribute(
      "href",
      "/login?road=G-100-26059-671463",
    );
    // Beside a form, the road is the quieter choice: the form's button is the lime one.
    expect(save.className).toMatch(/\bbg-card\b/);
    expect(save.className).not.toMatch(/\bbg-primary\b/);
    // Side by side from a tablet up, one above the other on a phone.
    const grid = b.querySelector("[data-choice=email]")!.parentElement!;
    expect(grid.className).toMatch(/\bgrid-cols-1\b/);
    expect(grid.className).toMatch(/\blg:grid-cols-\[1\.3fr_1fr\]/);
  });

  it("keeps the number in this browser too, so it survives the emailed code", () => {
    render(<LookupFollowBox kind="receipt" email={<p>form</p>} carried={{ number: "IOE0000000011", form: "I-485" }} />);
    fireEvent.click(screen.getByRole("link", { name: "Save it to my road" }));
    expect(JSON.parse(window.localStorage.getItem("pt:lookup-number")!).road).toBe("IOE0000000011_I-485");
    expect(capture).toHaveBeenCalledWith("lookup_box_road", { door: "signup", kind: "receipt", carried: true });
  });

  it("gives a decided case its road alone, as the one lime action", () => {
    render(<LookupFollowBox kind="perm" email={null} carried={{ number: "G-100-26059-671463" }} />);
    const b = box();
    expect(b.querySelector("[data-choice=email]")).toBeNull();
    const save = within(b).getByRole("link", { name: "Save it to my road" });
    expect(save.className).toMatch(/\bbg-primary\b/);
  });

  it("names a block's email by the block and carries no number, since the road takes the reader's own receipt", () => {
    render(<LookupFollowBox kind="block" emailTitle="Email me when IOE09366 moves" email={<p>follow form</p>} />);
    const b = box();
    expect(within(b).getByRole("heading", { name: "Keep up with this block" })).toBeInTheDocument();
    expect(within(b).getByRole("heading", { name: "Email me when IOE09366 moves" })).toBeInTheDocument();
    expect(within(b).getByRole("heading", { name: "Keep your own receipt on your road" })).toBeInTheDocument();
    expect(within(b).getByRole("link", { name: "Save it to my road" })).toHaveAttribute("href", "/signup?side=waiting");
    fireEvent.click(within(b).getByRole("link", { name: "Save it to my road" }));
    expect(window.localStorage.getItem("pt:lookup-number")).toBeNull();
  });

  it("draws the email alone where the road can't hold the number, and nothing when neither applies", () => {
    const { rerender, container } = render(<LookupFollowBox kind="pwd" email={<p>form</p>} road={false} />);
    expect(screen.queryByRole("link", { name: "Save it to my road" })).toBeNull();
    expect(screen.getByText("form")).toBeInTheDocument();
    rerender(<LookupFollowBox kind="pwd" email={null} road={false} />);
    expect(container.innerHTML).toBe("");
  });

  it("never promises a wage request an email the road doesn't send", () => {
    render(<LookupFollowBox kind="pwd" email={<p>form</p>} carried={{ number: "P-100-26125-868956" }} />);
    expect(box().querySelector("[data-choice=road]")!.textContent).not.toMatch(/email/i);
  });

  it("promises a case's email only while the case can still move, and the number only when it's carried", () => {
    const { rerender } = render(<LookupFollowBox kind="perm" email={<p>form</p>} carried={{ number: "G-100-26059-671463" }} />);
    const road = () => box().querySelector("[data-choice=road]")!.textContent ?? "";
    expect(road()).toContain("You get an email when DOL moves it. The number comes with you.");
    rerender(<LookupFollowBox kind="perm" email={null} carried={{ number: "G-100-26059-671463" }} />);
    expect(road()).not.toMatch(/email/i);
    rerender(<LookupFollowBox kind="block" email={<p>form</p>} />);
    expect(road()).toContain("You get an email when USCIS moves it.");
    expect(road()).not.toContain("The number comes with you");
  });
});
