import { describe, expect, it, vi } from "vitest";

type Update = (store: unknown, args: Record<string, unknown>) => void;
const updates: Record<string, Update> = {};
vi.mock("convex/react", () => ({
  useMutation: (ref: string) => ({ withOptimisticUpdate: (update: Update) => { updates[ref] = update; return vi.fn(); } }),
}));
vi.mock("@convex/_generated/api", () => ({
  api: { notifications: new Proxy({}, { get: (_, name) => String(name) }) },
}));

import { useNotificationActions } from "../useNotificationActions";

/** What Convex holds on screen: each open query's arguments and answer. */
function screen() {
  const row = (id: string, isRead: boolean, type = "system") => ({ _id: id, isRead, type });
  const open: Record<string, { args: Record<string, unknown>; value: unknown }[]> = {
    getRecentNotifications: [{ args: { limit: 5 }, value: [row("a", false), row("b", true)] }],
    getNotifications: [
      { args: { filters: {} }, value: { notifications: [row("a", false), row("b", true), row("c", false)], nextCursor: null, hasMore: false } },
      { args: { filters: { isRead: false } }, value: { notifications: [row("a", false), row("c", false)], nextCursor: null, hasMore: false } },
    ],
    getUnreadCount: [{ args: {}, value: 2 }],
    getNotificationStats: [{ args: {}, value: { total: 3, unread: 2, byType: { system: 3 }, capped: false } }],
  };
  const store = {
    getAllQueries: (ref: string) => open[ref] ?? [],
    setQuery: (ref: string, args: unknown, value: unknown) => {
      const q = open[ref]!.find((x) => x.args === args)!;
      q.value = value;
    },
  };
  const ids = (n: number) => (open.getNotifications![n]!.value as { notifications: { _id: string; isRead: boolean }[] }).notifications.map((r) => `${r._id}${r.isRead ? "" : "*"}`);
  return { open, store, ids, count: () => open.getUnreadCount![0]!.value, stats: () => open.getNotificationStats![0]!.value };
}

describe("a press on a notification shows before the server answers", () => {
  useNotificationActions();

  it("reading one takes it off the unread tab and the bell, once", () => {
    const s = screen();
    updates.markAsRead!(s.store, { notificationId: "a" });
    expect(s.ids(0)).toEqual(["a", "b", "c*"]);
    expect(s.ids(1)).toEqual(["c*"]);
    expect(s.count()).toBe(1);
    expect(s.stats()).toMatchObject({ total: 3, unread: 1 });
  });

  it("deleting a read one leaves the bell alone, and an unread one takes both down", () => {
    const s = screen();
    updates.deleteNotification!(s.store, { notificationId: "b" });
    expect(s.count()).toBe(2);
    expect(s.stats()).toMatchObject({ total: 2, unread: 2, byType: { system: 2 } });
    updates.deleteNotification!(s.store, { notificationId: "a" });
    expect(s.ids(0)).toEqual(["c*"]);
    expect(s.count()).toBe(1);
  });

  it("marking all clears the bell, whatever is on screen", () => {
    const s = screen();
    updates.markAllAsRead!(s.store, {});
    expect(s.ids(0)).toEqual(["a", "b", "c"]);
    expect(s.ids(1)).toEqual([]);
    expect(s.count()).toBe(0);
    expect(s.stats()).toMatchObject({ total: 3, unread: 0 });
  });
});
