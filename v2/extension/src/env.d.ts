/**
 * A site module the extension imports (convex/lib/links.ts) reads `process.env` inside a function the extension never
 * calls, and the bundle drops it. This names `process` for the typechecker only; nothing in the extension reads it.
 */
declare const process: { env: Record<string, string | undefined> };
