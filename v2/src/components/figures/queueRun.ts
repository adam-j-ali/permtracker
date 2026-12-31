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
