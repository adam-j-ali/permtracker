import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { IntentLink } from "./intent-link";
import { LandOn } from "./land-on";
import { OpenAtEnd } from "./open-at-end";
import { LinkPending, PendingLink } from "./pending-link";
import { SiteImage } from "./site-image";
import { SpotPicture } from "./spot-picture";

/** The links that pre-load on intent and show a page on its way, the site's pictures, a wide box that opens at its
 *  newest end, and the part a shared link lands on. */
const meta = {
  title: "UI/LinksAndPictures",
  component: IntentLink,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { href: "#" },
} satisfies Meta<typeof IntentLink>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LoadsOnIntent: Story = {
  args: { href: "/perm-employers", className: "link inline-flex min-h-11 items-center", children: "PERM employers" },
};

export const ShowsItsPageComing: Story = {
  render: () => (
    <ul className="grid gap-1 text-base">
      <li>
        <PendingLink href="/perm-employers" className="link inline-flex min-h-11 items-center">
          PERM employers
        </PendingLink>
      </li>{" "}
      <li>
        <IntentLink href="/perm-queue" className="link inline-flex min-h-11 items-center gap-2">
          The PERM queue <LinkPending />
        </IntentLink>
      </li>
    </ul>
  ),
};

export const Photo: Story = {
  render: () => (
    <figure className="m-0 max-w-md">
      <SiteImage
        src="/images/journey/filing-forms.jpg"
        alt="A person sorting printed government forms, a phone calculator and a pen on a white floor"
        width={800}
        height={459}
        sizes="(min-width: 640px) 448px, 100vw"
        className="block h-auto w-full border-2 border-border"
      />{" "}
      <figcaption className="mt-2 text-sm text-soft">A photograph through the site&apos;s image loader.</figcaption>
    </figure>
  ),
};

export const DrawnPicture: Story = {
  render: () => (
    <div className="flex max-w-lg items-center gap-5">
      <SpotPicture name="topic-queue" alt="" className="w-28 shrink-0" />{" "}
      <p className="text-base">A drawn picture beside the words it illustrates, hidden from screen readers.</p>
    </div>
  ),
};

export const WideOpensAtEnd: Story = {
  render: () => (
    <OpenAtEnd className="max-w-xs border-2 border-border">
      <p className="w-[40rem] p-3 text-base">The oldest months sit at the left. The newest sit at the right, in view first.</p>
    </OpenAtEnd>
  ),
};

export const LandsOnAPart: Story = {
  render: () => (
    <div>
      <p id="story-landing" className="text-base">
        The part a shared link names comes into view when the page opens.
      </p>
      <LandOn id="story-landing" />
    </div>
  ),
};
