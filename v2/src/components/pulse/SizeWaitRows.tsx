import type { SizeWait } from "@/lib/employerSize";
import { formatInt } from "@/lib/format";

/** The wait at each employer size, as words: the sizes' waits sit days apart, so bars of them would look alike. */
export function SizeWaitRows({ bands }: { bands: readonly SizeWait[] }) {
  return (
    <ul className="text-base">
      {bands.map((b) => (
        <li key={b.label} className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2">
          <span>{b.label}</span>{" "}
          <span className="font-mono tabular-nums">{`${formatInt(b.p50)} days, ${formatInt(b.n)} cases`}</span>{" "}
        </li>
      ))}
    </ul>
  );
}
