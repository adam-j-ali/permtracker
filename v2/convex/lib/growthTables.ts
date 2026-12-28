/** The two tables behind the admin's Analytics tab (convex/growth.ts). Their own file, so schema.ts imports no function module. */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const hours = v.array(v.number());
const orNull = v.union(v.number(), v.null());

export const visitsValidator = v.object({
  views: v.number(),
  lookups: orNull,
  receiptLookups: orNull,
  from: v.object({
    google: v.optional(v.number()),
    direct: v.optional(v.number()),
    ai: v.optional(v.number()),
    social: v.optional(v.number()),
    search: v.optional(v.number()),
    other: v.optional(v.number()),
  }),
  /** By alert kind; absent on a day read before the forms were. */
  forms: v.optional(v.record(v.string(), v.object({ seen: v.number(), started: v.number(), sent: v.number() }))),
});

/** One row per Eastern day: counts only, nothing about who. */
export const growthDays = defineTable({
  day: v.string(),
  accounts: v.object({ all: v.number(), practice: v.number(), waiting: v.number(), other: v.number(), unsaid: v.number(), byHour: hours }),
  cases: v.object({ all: v.number(), people: v.number(), byHour: hours }),
  alerts: v.object({ all: v.number(), asked: v.number(), stopped: v.number(), byKind: v.record(v.string(), v.number()), byHour: hours }),
  /** Absent on a day not counted since these were added. */
  receipts: v.optional(v.object({ typed: v.number(), blocks: v.number() })),
  visits: v.optional(visitsValidator),
  people: v.optional(v.object({ active7: v.number(), active30: v.number(), quiet30: v.number(), total: v.number() })),
  countedAt: v.number(),
}).index("by_day", ["day"]);

/** One row per week of sign-ups (its Monday): how many joined and how many were seen again later. */
export const growthWeeks = defineTable({
  week: v.string(),
  joined: v.number(),
  practice: v.number(),
  back1: orNull,
  back7: orNull,
  back30: orNull,
  withCase: v.number(),
}).index("by_week", ["week"]);
