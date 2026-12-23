"use client";

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { useQueryParam, writeQuery } from "@/components/ui/pagination";
import { OFFICE_GROUP_PARAM, type OfficeGroup, type OfficeGroupId } from "@/lib/officeGroups";
import { cn } from "@/lib/utils";

/**
 * One office's figures for one group at a time (src/lib/officeGroups.ts): a row of choices near the top of the page,
 * and the parts of the page that belong to a group, each shown only while its group is picked.
 *
 * - The server renders the page's default group: every part is in the HTML, the other groups' parts `hidden`, so the
 *   prerendered first screen is whole and the page stays static. The address is read in the browser, never through
 *   useSearchParams (it would turn the route dynamic or bail the page out to client rendering).
 * - The pick lives in the address (`?group=family`), so a shared link opens on it; picking replaces the entry, so
 *   Back leaves the page rather than stepping through picks.
 * - A link to a part of the page (`#family`, `#n400`, `#reported-cases`) opens a group that holds that part.
 * - A radio group: the picked choice is lime; arrow keys move the pick and the focus with it, Home and End jump to
 *   the ends, and Tab leaves the row.
 */

interface GroupState {
  groups: readonly OfficeGroup[];
  active: OfficeGroupId;
  pick: (id: OfficeGroupId) => void;
}

const Groups = createContext<GroupState | null>(null);

/** The groups a part of the page belongs to, on its wrapper, so a link into it can find them. */
const PANEL_ATTR = "data-office-groups";

/** The id a `#fragment` names; "" when it can't be read. */
function fragmentId(hash: string): string {
  try {
    return decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return "";
  }
}

/** The groups that show `el`: the ones every group wrapper around it names; null when no wrapper holds it. */
function groupsShowing(el: Element): string[] | null {
  let allowed: string[] | null = null;
  for (let p = el.closest(`[${PANEL_ATTR}]`); p; p = p.parentElement?.closest(`[${PANEL_ATTR}]`) ?? null) {
    const ids = (p.getAttribute(PANEL_ATTR) ?? "").split(" ");
    allowed = allowed ? allowed.filter((g) => ids.includes(g)) : ids;
  }
  return allowed;
}

export function OfficeGroupProvider({
  groups,
  defaultGroup,
  children,
}: {
  groups: readonly OfficeGroup[];
  defaultGroup: OfficeGroupId;
  children: ReactNode;
}) {
  const [raw] = useQueryParam(OFFICE_GROUP_PARAM);
  const active = groups.find((g) => g.id === raw)?.id ?? defaultGroup;
  const pick = useCallback((id: OfficeGroupId) => writeQuery({ [OFFICE_GROUP_PARAM]: id }, { replace: true }), []);

  // A link into a part another group holds opens that group (the default when it's one of them), then the part: on
  // arrival, when the #fragment changes, and on a click of a link whose #fragment the address already holds.
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    const reveal = (id: string) => {
      const el = id ? document.getElementById(id) : null;
      // Only a part a group's wrapper hides: anything else hidden isn't the switch's to open.
      if (!el || !el.closest("[hidden]")?.hasAttribute(PANEL_ATTR)) return;
      const allowed = groupsShowing(el) ?? [];
      const next = allowed.includes(defaultGroup) ? defaultGroup : groups.find((g) => allowed.includes(g.id))?.id;
      if (!next) return;
      setTarget(id);
      pick(next);
    };
    const fromAddress = () => reveal(fragmentId(window.location.hash));
    const onClick = (e: MouseEvent) => {
      const href = e.target instanceof Element ? e.target.closest("a[href^='#']")?.getAttribute("href") : null;
      if (href) reveal(fragmentId(href));
    };
    fromAddress();
    window.addEventListener("hashchange", fromAddress);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", fromAddress);
      document.removeEventListener("click", onClick);
    };
  }, [defaultGroup, groups, pick]);
  useEffect(() => {
    const el = target ? document.getElementById(target) : null;
    if (!el || el.closest("[hidden]")) return;
    el.scrollIntoView({ block: "start" });
    setTarget(null);
  }, [target, active]);

  return <Groups.Provider value={{ groups, active, pick }}>{children}</Groups.Provider>;
}

/**
 * The row of choices. It stays under the site header while the page scrolls, as the page's part bar did, so a reader
 * deep in the timelines can switch without going back up. Nothing when the office holds one group.
 */
export function OfficeGroupSwitch({ label, className }: { label: string; className?: string }) {
  const state = useContext(Groups);
  const labelId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const row = useRef<HTMLDivElement>(null);
  const picked = state ? state.groups.findIndex((g) => g.id === state.active) : -1;
  // On a phone the row scrolls sideways: keep the picked choice in view, without moving the page.
  useEffect(() => {
    const list = row.current;
    const button = buttons.current[picked];
    if (!list || !button) return;
    const left = button.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + button.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = Math.max(0, left - 16);
    }
  }, [picked]);
  if (!state || state.groups.length < 2) return null;
  const { groups, active, pick } = state;
  const at = Math.max(0, groups.findIndex((g) => g.id === active));

  function go(i: number) {
    const next = (i + groups.length) % groups.length;
    pick(groups[next]!.id);
    buttons.current[next]?.focus();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, () => void> = {
      ArrowRight: () => go(at + 1),
      ArrowDown: () => go(at + 1),
      ArrowLeft: () => go(at - 1),
      ArrowUp: () => go(at - 1),
      Home: () => go(0),
      End: () => go(groups.length - 1),
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      move();
    }
  }

  return (
    <div
      className={cn(
        // The part bar's place and ground (ChapterNav): under the fixed header, its rules a painted layer. Not pinned
        // on a phone, where its rows would hold a third of the screen.
        "chapter-ground top-(--site-header-h) sm:sticky z-30 -mx-4 min-w-0 px-4 sm:-mx-6 sm:px-6 print:hidden",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <p id={labelId} className="hidden shrink-0 text-sm font-semibold text-muted-foreground lg:block">
          {label}
        </p>{" "}
        {/* `sm:max-lg:pl-8`: below lg the data rail's 44px handle is fixed at the screen's left edge at this height. A
            phone takes two to a row. */}
        <div
          ref={row}
          role="radiogroup"
          aria-labelledby={labelId}
          onKeyDown={onKeyDown}
          className="grid min-w-0 flex-1 grid-cols-2 gap-2 py-2 pr-1 sm:flex sm:flex-wrap sm:max-lg:pl-8"
        >
          {groups.map((g, i) => {
            const on = g.id === active;
            return (
              <Fragment key={g.id}>
                {" "}
                <button
                  ref={(el) => {
                    buttons.current[i] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  onClick={() => {
                    if (!on) pick(g.id);
                  }}
                  className={cn(choiceVariants({ on }), "max-sm:min-w-0 max-sm:px-2 sm:shrink-0 sm:whitespace-nowrap")}
                >
                  {keepWhole(g.label)}
                </button>
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * A part of the page that belongs to some groups: shown while one of them is picked, `hidden` otherwise. Outside a
 * provider (an office with one group) it always shows.
 */
export function OfficeGroupPanel({
  groups,
  children,
  className,
}: {
  groups: readonly OfficeGroupId[];
  children: ReactNode;
  className?: string;
}) {
  const state = useContext(Groups);
  const shown = !state || groups.includes(state.active);
  return (
    <div {...{ [PANEL_ATTR]: groups.join(" ") }} hidden={!shown} className={className}>
      {children}
    </div>
  );
}
