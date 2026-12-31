/** One day, midnight to midnight, with the quiet hours shaded. It draws what the two time boxes say. */

const DAY_MINUTES = 24 * 60;
const TICKS = ["12 AM", "6 AM", "12 PM", "6 PM", "12 AM"] as const;

const minutesOf = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** The shaded stretches as [from, width] shares of the day: two where the hours run past midnight. */
function stretches(start: string, end: string): [number, number][] {
  const [from, to] = [minutesOf(start), minutesOf(end)];
  const spans: [number, number][] = from <= to ? [[from, to]] : [[from, DAY_MINUTES], [0, to]];
  return spans.filter(([a, b]) => b > a).map(([a, b]) => [(a / DAY_MINUTES) * 100, ((b - a) / DAY_MINUTES) * 100]);
}

export function QuietDayBar({ start, end, on, label }: { start: string; end: string; on: boolean; /** What the bar shows, in words. */ label: string }) {
  return (
    <figure className="m-0" role="img" aria-label={label}>
      <div aria-hidden="true">
        <div className="relative h-10 border-2 border-foreground bg-primary">
          {on
            ? stretches(start, end).map(([from, width]) => (
                <span key={from} className="absolute inset-y-0 bg-foreground" style={{ left: `${from}%`, width: `${width}%` }} />
              ))
            : null}
        </div>{" "}
        <div className="mt-1 flex justify-between text-sm text-muted-foreground">
          {TICKS.map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>{" "}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
          <span className="flex items-center gap-1.5">
            <span className="size-3 border border-foreground bg-primary" /> Push arrives
          </span>{" "}
          {on ? (
            <span className="flex items-center gap-1.5">
              <span className="size-3 border border-foreground bg-foreground" /> Held
            </span>
          ) : null}
        </p>
      </div>
    </figure>
  );
}
