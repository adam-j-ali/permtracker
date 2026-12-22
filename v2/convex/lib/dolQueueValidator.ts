import { v } from "convex/values";

import { DOL_QUEUES } from "./mailKinds";

/** One of DOL's queues a month alert can follow, from the one list (`DOL_QUEUES`): the tables and both channels. */
export const dolQueueValidator = v.union(...DOL_QUEUES.map((q) => v.literal(q)));
