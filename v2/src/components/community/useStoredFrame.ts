"use client";

import { useState } from "react";

import type { Frames } from "@/lib/reportedSummary";
import { STANDING_FRAME, timeFrameKey, type TimeFrame } from "@/lib/timeFrame";

/** A reader's pick among a figure's stored time frames, and a getter for it: the standing figure until another is picked. */
export function useStoredFrame(): { time: TimeFrame; setTime: (t: TimeFrame) => void; of: <T>(standing: T, frames: Frames<T> | undefined) => T | undefined } {
  const [time, setTime] = useState<TimeFrame>(STANDING_FRAME);
  const key = timeFrameKey(time);
  return { time, setTime, of: (standing, frames) => (key === timeFrameKey(STANDING_FRAME) ? standing : frames?.[key]) };
}
