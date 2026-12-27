import { expect, it } from "vitest";

import { dayCounts, dayKey } from "./dayCounts";
import type { CalendarEvent, Urgency } from "./types";

const on = (day: number, urgency: Urgency) => ({ start: new Date(2026, 11, day), urgency }) as CalendarEvent;

it("counts a day's entries, urgent when one is late or due within a week and past only when all are", () => {
  const counts = dayCounts([on(6, "done"), on(6, "overdue"), on(8, "done"), on(8, "done"), on(20, "normal"), on(20, "done"), on(22, "urgent")]);
  const of = (day: number) => counts.get(dayKey(new Date(2026, 11, day)));
  expect(of(6)).toEqual({ total: 2, urgent: true, done: false });
  expect(of(8)).toEqual({ total: 2, urgent: false, done: true });
  expect(of(20)).toEqual({ total: 2, urgent: false, done: false });
  expect(of(22)).toEqual({ total: 1, urgent: true, done: false });
  expect(of(23)).toBeUndefined();
});
