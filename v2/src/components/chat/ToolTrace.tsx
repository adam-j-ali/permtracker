"use client";

import { createContext, useContext } from "react";

import { CopyButton } from "@/components/ui/copy-button";

/** Whether each finished step also shows exactly what was asked and answered: an admin's own chat, nobody else's. */
export const ToolTraceContext = createContext(false);

/** The most of one answer that is drawn; Copy takes all of it. */
const SHOWN = 20_000;

/** JSON laid out a line a field; anything else as it came. */
export function traceText(raw: string | undefined): string {
  if (!raw) return "";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function TraceBlock({ label, raw }: { label: string; raw: string | undefined }) {
  const text = traceText(raw);
  return (
    <div className="mt-2">
      <p className="flex items-center justify-between gap-2 text-sm font-medium">
        <span>{label}</span>{" "}
        {text ? <CopyButton text={text} label={`Copy ${label.toLowerCase()}`} /> : null}
      </p>{" "}
      <pre
        className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap border border-border bg-background p-2 font-mono text-sm [overflow-wrap:anywhere]"
        tabIndex={0}
        aria-label={label}
        data-private
      >
        {text ? text.slice(0, SHOWN) : "Nothing"}
        {text.length > SHOWN ? `\n… ${(text.length - SHOWN).toLocaleString("en-US")} more characters: Copy takes them all` : ""}
      </pre>
    </div>
  );
}

/** Under a finished step, for an admin: what the assistant asked the tool, and the whole answer or error it got. */
export function ToolTrace({ tool, args, result, executedAt }: { tool: string; args: string; result?: string; executedAt?: number }) {
  if (!useContext(ToolTraceContext)) return null;
  return (
    <div className="px-2 pb-3 pl-8">
      <p className="font-mono text-sm text-muted-foreground">
        {tool}
        {executedAt ? `, ${new Date(executedAt).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "medium" })} ET` : ""}
      </p>
      <TraceBlock label="What it asked" raw={args} />
      <TraceBlock label="What it got back" raw={result} />
    </div>
  );
}
