/**
 * At most `limit` database reads at once in one process, the rest waiting their turn in order.
 *
 * Used while `next build` prerenders and by a development server, never by the live site. Each build worker renders up to 8 pages at once and each page reads several
 * times, so a build sent 100+ reads at a time through the tunnel to the live database, and the live site's own reads
 * waited behind them past their 20 s deadline on every deploy (Sentry: "local read never started, waited 20 s, 270 more
 * waiting"). The database has two cores, so more reads in flight than a handful add queueing, never speed.
 */
export function readLimiter(limit: number): <T>(run: () => Promise<T>) => Promise<T> {
  const max = Math.max(1, Math.floor(limit));
  let active = 0;
  const waiting: (() => void)[] = [];
  const release = () => {
    active -= 1;
    const next = waiting.shift();
    if (next) next();
  };
  return async <T>(run: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    active += 1;
    try {
      return await run();
    } finally {
      release();
    }
  };
}

/** Reads a build worker may have in flight at once: BUILD_DB_READS, else 4. */
export function buildReadLimit(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.BUILD_DB_READS);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 4;
}

/** Reads a development server may have in flight at once: DEV_DB_READS, else 1: several copies run at once. */
export function devReadLimit(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.DEV_DB_READS);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/**
 * How many reads this process may have in flight, or null for no limit (the live site). A development server reads the
 * live database through the tunnel: one rendering a heavy page over and over held 20 connections and took the server's
 * load from 5 to 40 (Dec 22 2026), and four of them at 2 reads each helped hold the live site's reads past their deadline
 * (Dec 26 2026).
 */
export function readsAtOnce(env: Record<string, string | undefined> = process.env): number | null {
  if (env.NEXT_PHASE === "phase-production-build") return buildReadLimit(env);
  return env.NODE_ENV === "development" ? devReadLimit(env) : null;
}
