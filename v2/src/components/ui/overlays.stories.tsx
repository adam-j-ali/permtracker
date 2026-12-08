import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { ErrorBoundary } from "./error-boundary";
import { Lightbox } from "./lightbox";
import { ScrollArea } from "./scroll-area";
import { UnsavedChangesDialog } from "./unsaved-changes-dialog";

/** The pieces that open over or around a page: a confirmation, a menu, a picture made larger, a scrolling area, and
 *  the box a broken part falls back to. */
const meta = {
  title: "UI/Overlays",
  component: Lightbox,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  args: { children: null },
} satisfies Meta<typeof Lightbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PictureLarger: Story = {
  args: {
    src: "/images/extension/popup-cases.webp",
    alt: "The extension's list of saved cases",
    caption: "The extension lists each saved case with its status.",
    children: <span className="link">Open the picture larger</span>,
  },
};

export const Confirmation: Story = {
  render: () => (
    <AlertDialog>
      <AlertDialogTrigger className="min-h-11 border-2 border-border px-3">Delete this case</AlertDialogTrigger>{" "}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this case?</AlertDialogTitle>{" "}
          <AlertDialogDescription>Its dates and notes go with it.</AlertDialogDescription>
        </AlertDialogHeader>{" "}
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel> <AlertDialogAction>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ),
};

export const Menu: Story = {
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger className="min-h-11 border-2 border-border px-3">Download</DropdownMenuTrigger>{" "}
      <DropdownMenuContent>
        <DropdownMenuItem>As a spreadsheet</DropdownMenuItem> <DropdownMenuItem>As JSON</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
};

export const ScrollingArea: Story = {
  render: () => (
    <ScrollArea className="h-32 w-64 border-2 border-border p-3">
      <ol className="space-y-1 text-base">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i}>
            {" "}
            Filing month {i + 1}
          </li>
        ))}
      </ol>
    </ScrollArea>
  ),
};

export const FallBack: Story = {
  render: () => (
    <ErrorBoundary fallback={<p className="text-base">This part couldn&apos;t load. The rest of the page still works.</p>}>
      <p className="text-base">A part that drew without trouble.</p>
    </ErrorBoundary>
  ),
};

export const LeaveWithoutSaving: Story = {
  render: () => (
    <div>
      <p className="text-base">The case form has changes that aren&apos;t saved.</p>{" "}
      <UnsavedChangesDialog open onStay={() => undefined} onLeave={() => undefined} />
    </div>
  ),
};
