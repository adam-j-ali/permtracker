/**
 * The average and "9 in 10 within" beside a median that was shown alone, from the floor for a new figure
 * (scripts/data/floors.json, `median`). Under it, nothing, so the median stands alone. The hourly build holds the
 * same rule for what it stores (scripts/lib_reported_summary.py _beside).
 */
import table from "../../scripts/data/floors.json";

export function spreadOf(days: readonly number[]): { mean?: number; p90?: number } {
  if (days.length < table.floors.median.min) return {};
  const sorted = [...days].sort((a, b) => a - b);
  return {
    mean: Math.round(sorted.reduce((sum, d) => sum + d, 0) / sorted.length),
    p90: sorted[Math.ceil((9 * sorted.length) / 10) - 1]!,
  };
}
