import type { ReactNode } from "react";
import {
  ArrowClockwiseIcon,
  BookmarkSimpleIcon,
  CaretLeftIcon,
  CopyIcon,
  DeviceMobileIcon,
  DotsThreeIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  ExportIcon,
  HouseIcon,
  PlusIcon,
  PlusSquareIcon,
  StarIcon,
} from "@phosphor-icons/react/ssr";

import type { StepPictureKey } from "@/lib/pwa/installSteps";
import { cn } from "@/lib/utils";

/**
 * The /app page's step pictures: the part of the browser each step touches, drawn with Phosphor icons and plain
 * shapes (never the browser's or the phone's own artwork), with the one place to tap marked by a lime edge. Only
 * the icon and the name in the install windows are ours, as the real files.
 *
 * Every picture is one frame of the same size and drawing style, in the site's tokens, so both themes work. The
 * frame carries the step's description as its accessible name, and the drawing inside is hidden from screen
 * readers.
 */

/** The marked spot: a lime edge clear of what it marks. */
const MARK = "outline outline-4 outline-offset-1 outline-primary";

function Frame({ alt, children, align = "center" }: { alt: string; children: ReactNode; align?: "top" | "center" | "bottom" }) {
  return (
    <div
      role="img"
      aria-label={alt}
      className={cn(
        "flex h-40 w-full flex-col overflow-hidden border-2 border-input bg-tint px-4",
        align === "top" && "justify-start pt-4",
        align === "center" && "justify-center",
        align === "bottom" && "justify-end pb-4",
      )}
    >
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** An icon drawn as a browser button: 28px, in a 44px box, optionally marked. */
function Btn({ icon, marked = false }: { icon: ReactNode; marked?: boolean }) {
  return (
    <span className={cn("inline-flex size-11 shrink-0 items-center justify-center text-foreground", marked && cn(MARK, "bg-card"))}>
      {icon}
    </span>
  );
}

/** The address, in a box like the one every browser draws. */
function Address({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <span className={cn("flex h-11 min-w-0 flex-1 items-center gap-2 border border-input bg-card px-3 text-sm text-foreground", className)}>
      <span className="truncate">permtracker.app</span>
      {children}
    </span>
  );
}

/** A row of a browser's menu or the Share list. */
function Row({ icon, text, marked = false }: { icon: ReactNode; text: string; marked?: boolean }) {
  return (
    <span className={cn("flex h-11 items-center justify-between gap-3 bg-card px-3 text-sm text-foreground", marked && MARK)}>
      <span className={cn(marked && "font-bold")}>{text}</span>
      {icon}
    </span>
  );
}

/** An install window: our icon and name, and its two buttons. */
function InstallWindow({ title, action, cancelFirst = true }: { title?: string; action: string; cancelFirst?: boolean }) {
  const cancel = <span className="inline-flex h-11 items-center px-3 text-sm text-foreground">Cancel</span>;
  const go = <span className={cn("inline-flex h-11 items-center bg-card px-3 text-sm font-bold text-foreground", MARK)}>{action}</span>;
  return (
    <span className="block border-2 border-input bg-card p-3">
      {title ? <span className="block text-sm font-bold text-foreground">{title}</span> : null}{" "}
      <span className={cn("flex items-center gap-3", title && "mt-2")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon file, drawn small */}
        <img src="/icon-192.png" alt="" width={40} height={40} className="size-10 shrink-0" />{" "}
        <span className="min-w-0">
          <span className="block text-sm font-bold text-foreground">PERM Tracker</span>{" "}
          <span className="block text-sm text-muted-foreground">permtracker.app</span>
        </span>
      </span>{" "}
      <span className="mt-2 flex justify-end gap-2">
        {cancelFirst ? (
          <>
            {cancel} {go}
          </>
        ) : (
          <>
            {go} {cancel}
          </>
        )}
      </span>
    </span>
  );
}

const ICON = "size-7";

export function StepPicture({ picture, alt }: { picture: StepPictureKey; alt: string }) {
  switch (picture) {
    case "ios-toolbar":
      return (
        <Frame alt={alt} align="bottom">
          <span className="flex items-center gap-2 border-t-2 border-input bg-card px-2 py-2">
            <Address className="justify-center" />{" "}
            <Btn icon={<ExportIcon weight="bold" className={ICON} />} marked />{" "}
            <Btn icon={<DotsThreeIcon weight="bold" className={ICON} />} />
          </span>
        </Frame>
      );
    case "ios-chrome-bar":
      return (
        <Frame alt={alt} align="top">
          <span className="flex items-center gap-2 border-b-2 border-input bg-card px-2 py-2">
            <Btn icon={<HouseIcon weight="bold" className={ICON} />} /> <Address />{" "}
            <Btn icon={<ExportIcon weight="bold" className={ICON} />} marked />
          </span>
        </Frame>
      );
    case "ios-sheet":
      return (
        <Frame alt={alt} align="center">
          <span className="flex flex-col gap-1">
            <Row icon={<CopyIcon weight="bold" className="size-5" />} text="Copy" />{" "}
            <Row icon={<BookmarkSimpleIcon weight="bold" className="size-5" />} text="Add Bookmark" />{" "}
            <Row icon={<PlusSquareIcon weight="bold" className="size-6" />} text="Add to Home Screen" marked />
          </span>
        </Frame>
      );
    case "ios-add":
      return (
        <Frame alt={alt} align="top">
          <span className="block border-2 border-input bg-card px-3 pb-3">
            <span className="flex items-center justify-between">
              <span className="inline-flex h-11 items-center text-sm text-foreground">Cancel</span>{" "}
              <span className="text-sm font-bold text-foreground">Add to Home Screen</span>{" "}
              <span className={cn("inline-flex h-11 items-center bg-card px-2 text-sm font-bold text-foreground", MARK)}>Add</span>
            </span>{" "}
            <span className="mt-1 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon file, drawn small */}
              <img src="/icon-192.png" alt="" width={40} height={40} className="size-10 shrink-0" />{" "}
              <span className="min-w-0">
                <span className="block text-sm font-bold text-foreground">PERM Tracker</span>{" "}
                <span className="block text-sm text-muted-foreground">permtracker.app</span>
              </span>
            </span>{" "}
            <span className="mt-2 flex items-center justify-between text-sm text-foreground">
              Open as Web App{" "}
              <span className="inline-flex h-6 w-10 items-center justify-end rounded-full bg-primary-text px-0.5">
                <span className="size-5 rounded-full bg-card" />
              </span>
            </span>
          </span>
        </Frame>
      );
    case "android-bar":
      return (
        <Frame alt={alt} align="top">
          <span className="flex items-center gap-2 border-b-2 border-input bg-card px-2 py-2">
            <Btn icon={<HouseIcon weight="bold" className={ICON} />} /> <Address />{" "}
            <Btn icon={<DotsThreeVerticalIcon weight="bold" className={ICON} />} marked />
          </span>
        </Frame>
      );
    case "android-menu":
      return (
        <Frame alt={alt} align="center">
          <span className="ml-auto flex w-full max-w-64 flex-col gap-1">
            <Row icon={<PlusIcon weight="bold" className="size-5" />} text="New tab" />{" "}
            <Row icon={<StarIcon weight="bold" className="size-5" />} text="Bookmarks" />{" "}
            <Row icon={<DeviceMobileIcon weight="bold" className="size-6" />} text="Add to home screen" marked />
          </span>
        </Frame>
      );
    case "android-install":
      return (
        <Frame alt={alt}>
          <InstallWindow title="Install app" action="Install" />
        </Frame>
      );
    case "desktop-bar":
      return (
        <Frame alt={alt} align="top">
          <span className="flex items-center gap-1 border-b-2 border-input bg-card px-2 py-2">
            <Btn icon={<CaretLeftIcon weight="bold" className="size-6" />} />{" "}
            <Btn icon={<ArrowClockwiseIcon weight="bold" className="size-6" />} />{" "}
            <Address className="pr-0">
              <span className="ml-auto" />
              <Btn icon={<DownloadSimpleIcon weight="bold" className="size-6" />} marked />
            </Address>
          </span>
        </Frame>
      );
    case "desktop-install":
      return (
        <Frame alt={alt}>
          <InstallWindow title="Install app?" action="Install" />
        </Frame>
      );
    case "desktop-window":
      // The real thing: the homepage as captured, in a window with its own title and no address bar.
      return (
        <Frame alt={alt} align="top">
          <span className="block border-2 border-b-0 border-input bg-card">
            <span className="flex h-8 items-center gap-2 border-b-2 border-input px-2 text-sm font-bold text-foreground">
              {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon file, drawn small */}
              <img src="/icon-192.png" alt="" width={16} height={16} className="size-4 shrink-0" /> PERM Tracker
            </span>{" "}
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed capture of the homepage */}
            <img src="/images/app/home-wide-light.webp" alt="" width={1280} height={800} loading="lazy" className="block h-auto w-full dark:hidden" />{" "}
            {/* eslint-disable-next-line @next/next/no-img-element -- the same capture in the dark theme */}
            <img src="/images/app/home-wide-dark.webp" alt="" width={1280} height={800} loading="lazy" className="hidden h-auto w-full dark:block" />
          </span>
        </Frame>
      );
    case "mac-file":
      return (
        <Frame alt={alt} align="top">
          <span className="flex items-center gap-4 border-b-2 border-input bg-card px-3 text-sm text-foreground">
            <span className="inline-flex h-9 items-center font-bold">Safari</span>{" "}
            <span className="inline-flex h-9 items-center bg-tint px-2 font-bold">File</span>{" "}
            <span className="inline-flex h-9 items-center">Edit</span> <span className="inline-flex h-9 items-center">View</span>
          </span>{" "}
          <span className="ml-14 flex w-56 flex-col gap-1 border-2 border-t-0 border-input bg-card p-1">
            <span className="flex h-9 items-center px-2 text-sm text-foreground">Share</span>{" "}
            <span className={cn("flex h-9 items-center px-2 text-sm font-bold text-foreground", MARK)}>Add to Dock</span>
          </span>
        </Frame>
      );
  }
}
