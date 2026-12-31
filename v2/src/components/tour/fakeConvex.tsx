import { useMemo, type ReactNode } from "react";
import { ConvexProvider, type ConvexReactClient } from "convex/react";
import { getFunctionName, type FunctionReference } from "convex/server";

import fixtures from "./tour-fixtures.json";

/**
 * A Convex client for Storybook that answers every query from
 * tour-fixtures.json: results recorded from the real queries over a sample
 * firm's cases (convex/__tests__/tourFixtures.test.ts). Mutations do nothing,
 * and so do actions the recording holds no answer for. A query with no recording stays loading and is logged, so a
 * picture can't quietly show a page that never received its data.
 */

const DATA = fixtures as Record<string, unknown>;

function resultFor(name: string, args: unknown, extra: Record<string, unknown> = {}): unknown {
  const key = `${name} ${JSON.stringify(args ?? {})}`;
  if (key in extra) return extra[key];
  const exact = DATA[key];
  if (exact !== undefined) return exact;
  const byName = Object.keys(DATA).find((k) => k.startsWith(`${name} `));
  if (byName) return DATA[byName];
  console.warn(`[tour] no recording for ${name}`, args);
  return undefined;
}

const CONNECTED = {
  hasInflightRequests: false,
  isWebSocketConnected: true,
  timeOfOldestInflightRequest: null,
  hasEverConnected: true,
  connectionCount: 1,
  connectionRetries: 0,
  inflightMutations: 0,
  inflightActions: 0,
};

const clientFor = (extra: Record<string, unknown>) =>
  ({
    watchQuery: (query: FunctionReference<"query">, args?: unknown) => {
      const name = getFunctionName(query);
      return {
        onUpdate: () => () => {},
        localQueryResult: () => resultFor(name, args, extra),
        localQueryLogs: () => undefined,
        journal: () => undefined,
      };
    },
    mutation: async () => null,
    // An action is answered only where the recording holds what the outside service would say.
    action: async (action: FunctionReference<"action">) => DATA[`${getFunctionName(action)} {}`] ?? null,
    prewarmQuery: () => {},
    connectionState: () => CONNECTED,
    subscribeToConnectionState: () => () => {},
    setAuth: () => {},
    clearAuth: () => {},
  }) as unknown as ConvexReactClient;

/** The client every story reads: the recording, with no backend. */
export const fakeClient = clientFor({});

/** The case ids in the order the sample firm's cases were created. */
export const TOUR_CASE_IDS = DATA["tour:caseIds"] as string[];

/** The day the recording was made; the pictures pin their clock to it. */
export const TOUR_TODAY = DATA["tour:today"] as string;

/** `extra` answers a query the recording doesn't hold, keyed as the recording is ("name {args}"). */
export function TourConvex({ children, extra }: { children: ReactNode; extra?: Record<string, unknown> }) {
  const client = useMemo(() => (extra ? clientFor(extra) : fakeClient), [extra]);
  return <ConvexProvider client={client}>{children}</ConvexProvider>;
}
