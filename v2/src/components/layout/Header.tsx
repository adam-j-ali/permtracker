"use client";

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { usePathname } from "next/navigation";
import { Fragment, useState, useEffect, useRef } from "react";
import { useNavigationLoading } from "@/hooks/useNavigationLoading";
import { useQuery } from "convex/react";
import { useLeave } from "@/hooks/useLeave";
import { afterUnsavedWork } from "@/lib/forms/unsavedGuard";
import { CaretDownIcon, ChatTextIcon, CircleNotchIcon, EyeSlashIcon, GearIcon as Settings, ListIcon as Menu, SignOutIcon, XIcon } from "@phosphor-icons/react";
import { usePrivacyMask } from "@/components/security/PrivacyMask";
import { PRIVACY_MASK_SHORTCUT, privacyMaskLabel } from "@/lib/privacyMask";
import { api } from "@convex/_generated/api";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { AUTHENTICATED_NAV_LINKS, ADMIN_NAV_LINK, PUBLIC_SITE_LINKS, WAITING_NAV_LINKS } from "@/lib/constants/navigation";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { useAdminAuth } from "@/lib/admin/adminAuth";
import { NavLink } from "@/components/ui/nav-link";
import { FeedbackDialog } from "./FeedbackDialog";
import { LogoMark } from "./LogoMark";
import { NotificationBell, NotificationDropdown } from "@/components/notifications";
import { AppSearch } from "@/components/search/AppSearch";
import { useNotificationToasts } from "@/hooks/useNotificationToasts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { keepWhole } from "@/components/ui/keep-whole";

// ============================================================================
// USER MENU COMPONENT
// ============================================================================

interface UserMenuProps {
  userName: string;
  userEmail: string | null;
  /** Opens the feedback form, which outlives this menu. */
  onFeedback: () => void;
}

function UserMenu({ userName, userEmail, onFeedback }: UserMenuProps) {
  const pathname = usePathname();
  const leave = useLeave();
  const { isNavigating: isNavigatingToSettings, navigateTo } = useNavigationLoading();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const privacy = usePrivacyMask();
  const maskLabel = privacyMaskLabel(useOnboardingOptional()?.side ?? null);

  const isOnSettingsPage = pathname === "/settings";

  // Close dropdown when navigation completes (pathname changes)
  useEffect(() => {
    setDropdownOpen(false);
  }, [pathname]);

  function handleSettingsClick(e: Event): void {
    if (isOnSettingsPage) return;
    e.preventDefault(); // Prevent Radix from closing the dropdown
    navigateTo("/settings");
  }

  function getSettingsLabel(): string {
    if (isNavigatingToSettings) return "Loading...";
    if (isOnSettingsPage) return "Already on Settings";
    return "Settings";
  }

  return (
    <DropdownMenu open={dropdownOpen} onOpenChange={setDropdownOpen}>
      <DropdownMenuTrigger
        className="group flex min-h-11 cursor-pointer items-center gap-1.5 pl-1 text-soft transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="grid size-9 place-items-center bg-foreground font-heading text-lg font-bold leading-none text-background">
          {userName.trim().charAt(0).toUpperCase()}
        </span>{" "}
        <span className="sr-only" data-private>{`Your account, ${userName}`}</span>
        <CaretDownIcon className="size-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="min-w-[180px] max-w-72 border-2 border-black bg-popover p-0 text-popover-foreground shadow-hard"
      >
        {/* The whole name, however long: the header has room for its first letter. */}
        <p className="break-words border-b border-border px-4 py-3 text-base font-semibold" data-private>
          {userName}
          {userEmail && userEmail !== userName ? <span className="block text-sm font-normal text-muted-foreground">{userEmail}</span> : null}
        </p>
        <DropdownMenuItem
          onSelect={handleSettingsClick}
          disabled={isNavigatingToSettings || isOnSettingsPage}
          className={cn(
            "flex min-h-11 cursor-pointer items-center gap-3 px-4 text-sm md:px-4",
            "border-b border-border",
            isOnSettingsPage
              ? "cursor-default bg-muted text-muted-foreground"
              : "hover:bg-muted"
          )}
        >
          {isNavigatingToSettings ? (
            <CircleNotchIcon className="size-4 animate-spin" />
          ) : (
            <Settings className={cn("size-4", isOnSettingsPage && "text-muted-foreground")} />
          )}
          {getSettingsLabel()}
        </DropdownMenuItem>

        {/* The privacy mask for screen sharing (src/lib/privacyMask.ts), one tap from any page. */}
        <DropdownMenuItem
          role="menuitemcheckbox"
          aria-checked={privacy.on}
          onSelect={() => void privacy.toggle()}
          aria-keyshortcuts={PRIVACY_MASK_SHORTCUT}
          className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border px-4 text-sm hover:bg-muted md:px-4"
        >
          <EyeSlashIcon className="size-4" />
          {maskLabel}
          {privacy.on ? <span className="ml-auto font-semibold">On</span> : null}
        </DropdownMenuItem>

        <DropdownMenuItem
          onSelect={onFeedback}
          className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-border px-4 text-sm hover:bg-muted md:px-4"
        >
          <ChatTextIcon className="size-4" />
          Give feedback
        </DropdownMenuItem>

        <DropdownMenuItem
          onSelect={() => afterUnsavedWork(() => void leave("chosen"))}
          className="flex min-h-11 cursor-pointer items-center gap-3 px-4 text-sm hover:bg-muted md:px-4"
        >
          <SignOutIcon className="size-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ============================================================================
// THE WAY OUT TO THE PUBLIC SITE
// ============================================================================

/**
 * The app's way to the public pages: its home page and the pages people look things up on, one tap from any screen. The
 * logo goes to the person's own home in here, so without this nothing in the header led back out. On a public page the
 * header's "My account" is the way in again.
 */
function PublicSiteMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="group flex h-11 cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-3 text-base text-soft transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="hover-underline whitespace-nowrap">Public site</span>
        <CaretDownIcon className="size-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[230px] border-2 border-black bg-popover p-0 text-popover-foreground shadow-hard">
        {PUBLIC_SITE_LINKS.map((link) => (
          <DropdownMenuItem key={link.href} asChild className="flex min-h-11 cursor-pointer items-center border-b border-border px-4 text-base last:border-b-0 hover:bg-muted">
            <IntentLink href={link.href}>{keepWhole(link.label)}</IntentLink>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ============================================================================
// HEADER COMPONENT
// ============================================================================

export default function Header(): React.ReactElement {
  const pathname = usePathname();
  const user = useQuery(api.users.currentUser);
  const leave = useLeave();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const privacy = usePrivacyMask();
  // Extracted to local variable (React Compiler disabled; kept for SWC safety)
  // No name on file: the part of the address before the @, never a generic "User".
  const displayName = user?.name || user?.email?.split("@")[0] || "Account";

  // Close mobile menu on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  // Escape closes the open sheet and gives focus back to the Menu button, as a dialog would.
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setIsMobileMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isMobileMenuOpen]);

  // Enable toast notifications for new notifications
  useNotificationToasts();

  // Check if user is admin (server-side, no secrets on client)
  const { isAdmin } = useAdminAuth();

  // Build nav links with conditional admin link
  // Someone waiting on their own green card reads the same pages under their own names.
  const onboarding = useOnboardingOptional();
  const side = onboarding?.side ?? null;
  // Until the account's side is read, the names the two sides don't share are placeholders, so none changes under the reader.
  const namesLoading = onboarding !== null && side === null;
  const baseLinks = side === "waiting" ? WAITING_NAV_LINKS : AUTHENTICATED_NAV_LINKS;
  const navLinks = isAdmin ? [...baseLinks, ADMIN_NAV_LINK] : baseLinks;

  return (
    // Black, like the public header (owner, Oct 15 2026). `dark` on the inner
    // row resolves every token in it to the dark theme, so its links read on
    // the black; menus open in a portal and keep the page's own theme.
    <header className="app-header sticky top-0 z-50 border-b-2 border-black bg-[#141414]">
      <div className="dark mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-2 px-4 text-foreground sm:px-8">
        {/* The same mark as the public header. The {" "} keeps the two words
            apart for anything that reads the page's text. */}
        <Link
          href="/dashboard"
          className="logo-link flex h-11 shrink-0 items-center gap-2 whitespace-nowrap font-heading text-xl font-bold text-foreground group/logo"
        >
          {/* Hover (Oct 15 2026: the logo gave no sign it's a link): a lit
              ground behind it, the mark tips, "Tracker" turns lime and the
              wordmark takes the lime underline (`.logo-link`). Loading, the
              mark spins (`LogoMark`). */}
          <LogoMark />
          <span className="hover-underline">
            <span className="text-primary-text">PERM</span>{" "}<span className="logo-word">Tracker</span>
          </span>
        </Link>

        <nav aria-label="App" className="flex items-center gap-1 xl:gap-4">
          <div data-tour="nav-links" className="hidden items-center lg:flex">
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Fragment key={link.href}>
                  <NavLink
                    href={link.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex h-11 items-center whitespace-nowrap border-b-2 text-base transition-colors",
                      // A sixth link has to fit the same row, so its links sit a little closer.
                      isAdmin ? "px-1.5 xl:px-2" : "px-2 xl:px-3",
                      isActive ? "border-primary-text text-foreground" : "border-transparent text-soft hover:text-foreground",
                    )}
                  >
                    {/* The same hover rule as the public header's links (SiteHeader's BarLink). */}
                    {namesLoading && !WAITING_NAV_LINKS.some((l) => l.label === link.label) ? (
                      <>
                        <Skeleton as="span" className="h-4 w-20" />
                        <span className="sr-only">{link.label}</span>
                      </>
                    ) : (
                      <span className={isActive ? undefined : "hover-underline"}>{keepWhole(link.label)}</span>
                    )}
                  </NavLink>{" "}
                </Fragment>
              );
            })}
            <PublicSiteMenu />
          </div>

          <AppSearch />

          <NotificationBell>
            <NotificationDropdown />
          </NotificationBell>

          {/* A slot its square and arrow fill: the person arrives from a query after the first paint, and a name's
              own width would either shove the links left or hold a gap beside a short one. */}
          <div className="hidden w-[62px] shrink-0 justify-end lg:flex">
            {user && <UserMenu userName={displayName} userEmail={user.email ?? null} onFeedback={() => setFeedbackOpen(true)} />}
          </div>

          <button
            ref={menuButtonRef}
            data-tour="nav-menu"
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="flex h-11 items-center gap-2 px-2 text-base font-semibold text-foreground hover:bg-accent lg:hidden"
            aria-expanded={isMobileMenuOpen}
            aria-controls="app-mobile-menu"
          >
            {isMobileMenuOpen ? <XIcon className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            {/* The narrowest phones have room for the lines alone. */}
            <span className="max-[359px]:sr-only">Menu</span>
          </button>
        </nav>
      </div>

      {/* The page behind the open sheet dims, as it does behind a dialog, and a tap on it closes
          the sheet. Not focusable: the Menu button and Escape are the keyboard's way out. */}
      {isMobileMenuOpen && (
        <div
          aria-hidden="true"
          data-testid="app-mobile-menu-backdrop"
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-x-0 bottom-0 top-[calc(4rem+2px)] bg-black/50 lg:hidden"
        />
      )}

      {/* The phone's menu: one sheet, and from md a narrow panel at the right edge, as the public menu is. */}
      {isMobileMenuOpen && (
        <div id="app-mobile-menu" className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem-2px)] overflow-y-auto overscroll-contain border-b-2 border-black bg-background px-4 pb-6 md:left-auto md:right-[calc(1rem_+_env(safe-area-inset-right,0px))] md:w-[26rem] md:border-x-2 lg:hidden">
          <nav aria-label="Menu" className="divide-y divide-border">
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <NavLink
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn("flex min-h-12 items-center text-lg", isActive ? "font-semibold text-foreground" : "text-soft")}
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  {keepWhole(link.label)}
                </NavLink>
              );
            })}

            <div className="py-3">
              <p id="app-menu-public" className="text-sm text-muted-foreground">Public site</p>{" "}
              <ul aria-labelledby="app-menu-public" className="grid grid-cols-2 gap-x-4">
                {PUBLIC_SITE_LINKS.map((link) => (
                  <Fragment key={link.href}>
                    <li>
                      <IntentLink href={link.href} onClick={() => setIsMobileMenuOpen(false)} className="flex min-h-11 items-center text-base text-soft">
                        {keepWhole(link.label)}
                      </IntentLink>
                    </li>{" "}
                  </Fragment>
                ))}
              </ul>
            </div>

            {user && (
              <div className="pt-3">
                <p className="text-sm text-muted-foreground" data-private>{displayName}</p>
                <NavLink
                  href="/settings"
                  className="flex min-h-12 items-center text-lg text-soft"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  {/* The gap sits inside: the link holds its own hidden mark first, and a gap after that pushed the row in. */}
                  <span className="flex items-center gap-3">
                    <Settings className="size-5" aria-hidden="true" />
                    Settings
                  </span>
                </NavLink>
                <button
                  type="button"
                  aria-pressed={privacy.on}
                  aria-keyshortcuts={PRIVACY_MASK_SHORTCUT}
                  onClick={() => void privacy.toggle()}
                  className="flex min-h-12 w-full items-center gap-3 text-left text-lg text-soft"
                >
                  <EyeSlashIcon className="size-5" aria-hidden="true" />
                  <span>{privacyMaskLabel(side)}</span>{" "}
                  {privacy.on ? <span className="ml-auto text-sm font-semibold text-foreground">On</span> : null}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    // This row goes with the menu: the form gives the cursor back to the Menu button when it closes.
                    menuButtonRef.current?.focus();
                    setIsMobileMenuOpen(false);
                    setFeedbackOpen(true);
                  }}
                  className="flex min-h-12 w-full items-center gap-3 text-left text-lg text-soft"
                >
                  <ChatTextIcon className="size-5" aria-hidden="true" />
                  Give feedback
                </button>
                <button
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    afterUnsavedWork(() => void leave("chosen"));
                  }}
                  className="flex min-h-12 w-full items-center gap-3 text-left text-lg text-soft"
                >
                  <SignOutIcon className="size-5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            )}
          </nav>
        </div>
      )}

      {/* Out here, so it stays when the menu that opened it closes. */}
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </header>
  );
}
