/**
 * The day the app's sample firm was recorded (convex/__tests__/tourFixtures.test.ts writes it into the recording):
 * every picture and clip of the app fixes its clock to it, so "due in 12 days" says what the sample data holds.
 */
import { readFileSync } from "node:fs";

const RECORDING = new URL("../src/components/tour/tour-fixtures.json", import.meta.url);

/** Mid-morning in New York on the recording's day. */
export const TOUR_NOW = new Date(`${JSON.parse(readFileSync(RECORDING, "utf8"))["tour:today"]}T15:00:00Z`);
