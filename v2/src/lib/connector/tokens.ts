/** The three things the token and revocation endpoints ask of Convex (convex/connectorTokens.ts). */
import "server-only";

import { fetchAction } from "convex/nextjs";
import type { FunctionArgs } from "convex/server";

import { api } from "@convex/_generated/api";

export const tradeCode = (args: FunctionArgs<typeof api.connectorTokens.exchange>) => fetchAction(api.connectorTokens.exchange, args);
export const tradeRefresh = (args: FunctionArgs<typeof api.connectorTokens.refresh>) => fetchAction(api.connectorTokens.refresh, args);
export const handBack = (args: FunctionArgs<typeof api.connectorTokens.revoke>) => fetchAction(api.connectorTokens.revoke, args);
