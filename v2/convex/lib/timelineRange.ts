import { v } from "convex/values";

/**
 * The timeline's spans, in months, centred on today. 36 and 48 reach a wage request and recruitment from two years
 * back, which 24 (twelve months either side) cut off (Dec 20 2026).
 */
export const TIME_RANGES = [3, 6, 12, 24, 36, 48] as const;
export type TimeRange = (typeof TIME_RANGES)[number];

export const timeRangeValidator = v.union(
  v.literal(3),
  v.literal(6),
  v.literal(12),
  v.literal(24),
  v.literal(36),
  v.literal(48),
);
