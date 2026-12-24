"use client";

import { useMutation } from "convex/react";
import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionReturnType } from "convex/server";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { UNREAD_COUNT_CAP } from "@convex/lib/notificationHelpers";

type Row = FunctionReturnType<typeof api.notifications.getRecentNotifications>[number];
/** What a press does to one row: the row as it now stands, or null when it's gone. */
type Change = (row: Row) => Row | null;

const { getRecentNotifications, getNotifications, getUnreadCount, getNotificationStats } = api.notifications;

/** Applies a press to every list already on screen, the bell's count and the page's totals, before the server answers. */
function applyNow(store: OptimisticLocalStore, change: Change) {
  const changed = new Map<string, { before: Row; after: Row | null }>();
  const turn = (rows: Row[]) =>
    rows.flatMap((row) => {
      const after = change(row);
      if (after !== row) changed.set(row._id, { before: row, after });
      return after === null ? [] : [after];
    });
  for (const { args, value } of store.getAllQueries(getRecentNotifications)) {
    if (value) store.setQuery(getRecentNotifications, args, turn(value));
  }
  for (const { args, value } of store.getAllQueries(getNotifications)) {
    if (!value) continue;
    const rows = turn(value.notifications);
    const wanted = args.filters?.isRead;
    store.setQuery(getNotifications, args, {
      ...value,
      notifications: wanted === undefined ? rows : rows.filter((row) => row.isRead === wanted),
    });
  }
  const presses = [...changed.values()];
  const fewerUnread = presses.filter(({ before, after }) => !before.isRead && (after === null || after.isRead)).length;
  const gone = presses.filter(({ after }) => after === null).map(({ before }) => before.type);
  for (const { args, value } of store.getAllQueries(getUnreadCount)) {
    // At the cap the real count is unknown, so it's left for the server.
    if (value !== undefined && value < UNREAD_COUNT_CAP) store.setQuery(getUnreadCount, args, Math.max(0, value - fewerUnread));
  }
  for (const { args, value } of store.getAllQueries(getNotificationStats)) {
    if (!value) continue;
    const byType = { ...value.byType };
    for (const type of gone) byType[type] = Math.max(0, (byType[type] ?? 0) - 1);
    store.setQuery(getNotificationStats, args, {
      ...value,
      total: Math.max(0, value.total - gone.length),
      unread: Math.max(0, value.unread - fewerUnread),
      byType,
    });
  }
}

const read: Change = (row) => (row.isRead ? row : { ...row, isRead: true });

/** Marks one read, marks all read, deletes one: each shows at once, and a press the server refuses is put back. */
export function useNotificationActions() {
  const only = (id: Id<"notifications">, change: Change): Change => (row) => (row._id === id ? change(row) : row);
  return {
    markAsRead: useMutation(api.notifications.markAsRead).withOptimisticUpdate((store, { notificationId }) =>
      applyNow(store, only(notificationId, read)),
    ),
    markAllAsRead: useMutation(api.notifications.markAllAsRead).withOptimisticUpdate((store) => {
      applyNow(store, read);
      for (const { args } of store.getAllQueries(getUnreadCount)) store.setQuery(getUnreadCount, args, 0);
      for (const { args, value } of store.getAllQueries(getNotificationStats)) {
        if (value) store.setQuery(getNotificationStats, args, { ...value, unread: 0 });
      }
    }),
    deleteNotification: useMutation(api.notifications.deleteNotification).withOptimisticUpdate((store, { notificationId }) =>
      applyNow(store, only(notificationId, () => null)),
    ),
  };
}
