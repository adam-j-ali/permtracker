import { v } from "convex/values";

/** A road's steps as an email's bar draws them (digestHelpers.ts DigestRoadTrack), in a scheduled email's arguments. */
export const roadTrackValidator = v.object({
  states: v.array(v.union(v.literal("done"), v.literal("now"), v.literal("ahead"))),
  next: v.optional(v.string()),
});
