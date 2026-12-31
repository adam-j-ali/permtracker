/** What's still in line after a queue has run for `t` of its own days: the oldest are decided first. */
export function remainingAt(
  run: { pace: number; earlier: number; months: readonly { inLine: number }[] },
  t: number,
): { earlier: number; months: number[] } {
  let decided = Math.max(0, run.pace * t);
  const earlier = Math.max(0, run.earlier - decided);
  decided = Math.max(0, decided - run.earlier);
  const months = run.months.map((m) => {
    const left = Math.max(0, m.inLine - decided);
    decided = Math.max(0, decided - m.inLine);
    return left;
  });
  return { earlier, months };
}

/** The oldest drawn month still with something in line after `t` of the queue's days; the picked one once none is. */
export function frontMonth(
  run: { pace: number; earlier: number; months: readonly { month: string; inLine: number }[]; pick: string },
  t: number,
): string {
  const left = remainingAt(run, t);
  return run.months.find((_, i) => left.months[i]! > 0)?.month ?? run.pick;
}
