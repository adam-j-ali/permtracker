"use client";

import { useEffect, useState } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { formatDollars } from "@/lib/format";
import { dataFetch } from "@/lib/net/dataFetch";
import { US_STATE_NAMES } from "@/lib/usStateNames";

const LEVELS = ["I", "II", "III", "IV"] as const;

interface Read {
  wageYear: number | null;
  areas: { yearly: (number | null)[] }[];
}

/** One level across the state's areas: the middle area's yearly wage, and the lowest and highest. */
function spread(areas: Read["areas"], level: number) {
  const v = areas.map((a) => a.yearly[level]).filter((n): n is number => n != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const at = Math.floor(v.length / 2);
  return { middle: v.length % 2 ? v[at]! : Math.round((v[at - 1]! + v[at]!) / 2), low: v[0]!, high: v[v.length - 1]! };
}

/**
 * DOL's four prevailing wage levels for the job's code in the job's state, on the case page. A case holds a state and
 * no wage area, so each level shows the state's middle area with its range. A read that fails says so.
 */
export function JobStateWages({ soc, state }: { soc: string; state: string }) {
  const [read, setRead] = useState<Read | "failed" | null>(null);

  useEffect(() => {
    let live = true;
    setRead(null);
    dataFetch(`/api/wage-levels/areas?soc=${encodeURIComponent(soc)}&state=${encodeURIComponent(state)}`)
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as ({ ok?: boolean } & Read) | null;
        if (live) setRead(r.ok && j?.ok ? j : "failed");
      })
      .catch(() => live && setRead("failed"));
    return () => {
      live = false;
    };
  }, [soc, state]);

  if (read === null) return null;
  if (read === "failed") return <p className="mt-3 text-base">DOL&apos;s wage levels couldn&apos;t be read just now.</p>;
  const levels = LEVELS.map((name, i) => ({ name, figure: spread(read.areas, i) }));
  if (levels.every((l) => !l.figure)) return null;
  const place = US_STATE_NAMES[state] ?? state;
  return (
    <div className="mt-4">
      <p className="text-base font-bold">
        DOL&apos;s four wage levels in {place}, a year{read.wageYear ? `, ${read.wageYear} wage year` : ""}
      </p>{" "}
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4 [&>*]:min-w-0">
        {levels.map(({ name, figure }) => (
          <div key={name} className="border-2 border-border p-3">
            <dt className="text-sm font-semibold">Level {name}</dt>{" "}
            <dd className="text-lg font-bold tabular-nums">{figure ? formatDollars(figure.middle) : "Not published"}</dd>{" "}
            {figure && figure.low !== figure.high ? (
              <dd className="text-sm text-muted-foreground">
                {formatDollars(figure.low)} to {formatDollars(figure.high)}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>{" "}
      {read.areas.length > 1 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {keepWhole("The large figure is the middle wage area in the state, with the lowest and highest underneath. The job's own area sets the wage.")}
        </p>
      ) : null}
    </div>
  );
}
