"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";

import { registerClearanceHost, type ClearanceRun } from "@/lib/net/clearance";
import type { ClearanceWidgetProps } from "./ClearanceWidget";

/**
 * Runs Turnstile for the data routes' clearance, mounted once in the public site's layout and once in the app's.
 *
 * It offers itself to src/lib/net/clearance.ts as the one thing that can run the check, and renders nothing until a
 * run starts; then it loads the widget (ClearanceWidget, Cloudflare's script with it) and shows it out of sight, or in
 * its panel when Cloudflare refused a request and a person has to answer. It never covers or replaces a page's
 * server-rendered content. If the widget's code can't load, the run ends as one that couldn't run, and the request
 * goes as it is.
 */
interface Running {
  id: number;
  mode: "background" | "person";
  finish: (result: ClearanceRun) => void;
}

export function DataClearance() {
  const running = useRef<Running | null>(null);
  const [view, setView] = useState<{ id: number; mode: "background" | "person" } | null>(null);
  const [Widget, setWidget] = useState<ComponentType<ClearanceWidgetProps> | null>(null);

  useEffect(() => {
    let seq = 0;
    const off = registerClearanceHost({
      run(mode) {
        return new Promise<ClearanceRun>((resolve) => {
          // One widget at a time: a person's run takes over from one out of sight, which ends as wanting a person.
          running.current?.finish(mode === "person" ? "needs-person" : "unavailable");
          const id = ++seq;
          let settled = false;
          const run: Running = {
            id,
            mode,
            finish(result) {
              if (settled) return;
              settled = true;
              if (running.current?.id === id) {
                running.current = null;
                setView(null);
              }
              resolve(result);
            },
          };
          running.current = run;
          setView({ id, mode });
          import("./ClearanceWidget").then(
            (m) => setWidget(() => m.ClearanceWidget),
            () => run.finish("unavailable"),
          );
        });
      },
    });
    return () => {
      off();
      running.current?.finish("unavailable");
    };
  }, []);

  if (!view || !Widget) return null;
  return <Widget key={view.id} mode={view.mode} onDone={(result) => running.current?.id === view.id && running.current.finish(result)} />;
}
