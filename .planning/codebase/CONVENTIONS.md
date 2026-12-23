# Coding Conventions

**Last checked:** 2026-12-23, against the code. The short list of rules every change follows is in
[`v2/CLAUDE.md`](../../v2/CLAUDE.md); this document shows how the patterns look.

## TypeScript

- Strict, with `noUncheckedIndexedAccess` (an array read may be `undefined`) and `noImplicitOverride`
- `interface` for props and object shapes, `type` for unions
- No `any`: use `unknown` and narrow it. The lint rule is a warning, and a warning fails CI
- An unused argument starts with `_`
- There are two type worlds: the app's `tsconfig.json` and Convex's own. `pnpm typecheck` runs both, plus Storybook, the
  extension and the SDK

## Names

- Booleans start with `is`, `has`, `should` or `can`
- Constants are `UPPER_SNAKE_CASE`; Convex tables are `camelCase`; Convex indexes are `by_…` in `snake_case`
- libSQL tables and columns are `snake_case`
- [STRUCTURE.md](STRUCTURE.md) has the file names

## Imports

Framework, then packages, then `@/` and `@convex/`, then relative files. Immigration rules come from `@/lib/perm` in the
app, never from a path inside `convex/lib/perm`. Server files import icons from `@phosphor-icons/react/ssr`.

## Pages

A signed-in page is a small server file that hands over to a client component:

```tsx
export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

export default function DashboardPage() {
  return <DashboardPageClient />;
}
```

A public page renders on the server and is prerendered or cached:

- It reads Convex through `queryStatic`, never `fetchQuery`, which turns the route dynamic.
- A `[param]` route needs `generateStaticParams`, except one that reads `searchParams`, which declares nothing static.
- A `loading.tsx` renders the page's own loading component. Prerendered pages have none.
- A client part that reads the address uses `useUrlSearchParams` inside a `SearchParamsBoundary`.
- Nothing above the fold starts hidden, because Motion's `initial` is written into the server's HTML.
- A client component's props travel in the page, so big arrays are packed and floats rounded.
- A `route.ts` exports handler names only.

## Convex functions

Read `convex/_generated/ai/guidelines.md` first. The shape, with made-up functions:

```ts
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx); // null when signed out
    if (!userId) return [];
    const { cases } = await readUserCases(ctx, userId);
    return cases;
  },
});

export const rename = mutation({
  args: { id: v.id("cases"), name: v.string() },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx); // throws when signed out
    const row = await ctx.db.get(args.id);
    await verifyOwnership(ctx, row, "case");
    validateInputLengths([{ value: args.name, name: "Name", limit: INPUT_LIMITS.SHORT }]);
    await ctx.db.patch(args.id, { employerName: args.name });
  },
});
```

- A list of someone's cases comes from `readUserCases` (`convex/lib/userCases.ts`), which says when it was cut short.
- A function only the server calls is `internalQuery`, `internalMutation` or `internalAction`.
- A public HTTP route checks its cheap guards and its budget first, then calls an internal mutation. A GET never writes.
- Patching a field to `undefined` deletes it.
- Users, cases and conversations are soft-deleted with `deletedAt`; reads leave those rows out.
- `ctx.scheduler.runAfter` returns nothing useful, so batched work reschedules itself.
- A public function the live site calls stays as a thin alias for a day after the site stops calling it.

## Public data

```ts
import { rows } from "@/lib/db/client";

const found = await rows<{ status: string; n: string }>(
  "SELECT current_status AS status, COUNT(*) AS n FROM perm_case_status WHERE filing_date = ? GROUP BY 1",
  [day],
);
const counts = found.map((r) => ({ status: r.status, n: Number(r.n) })); // integers arrive as strings
```

- A failed read throws. It never means "no record".
- A read the page can live without gets a deadline and `softFail`.
- A statement naming `lca_cases` can't join a main-database table.
- A `LIKE` goes through `src/lib/db/like.ts`.

## Dates

- Dates are `YYYY-MM-DD` strings. Never store a `Date`.
- Day math uses the helpers in `@/lib/perm`, which work in UTC.
- "Today" for a stamp or a day key is the Eastern day: `lib_days.today_et()` in Python.
- Every deadline comes from its calculator:

```ts
import { calculatePWDExpiration } from "@/lib/perm";
const expires = calculatePWDExpiration(determinationDate);
```

## One rule, one place

| Rule | Lives in |
|---|---|
| Deadlines, validation, date cascades | `convex/lib/perm/` |
| Month names and math | `convex/lib/months.ts` |
| Shares and percentages | `formatShareOf` in `convex/lib/format.ts` |
| Approval and denial rates | `convex/lib/approval.ts`, `scripts/lib_shares.py` |
| Wilson intervals | `convex/lib/wilson.ts`, `scripts/lib_wilson.py` |
| Entity addresses | `entityHref`, `entitySlug.ts`, `scripts/lib_slugs.py` |
| Case status colours and groups | `src/lib/statusTone.ts`, `src/lib/caseIndex/` |

When TypeScript and Python both need a rule, a shared file in `scripts/data/` or `scripts/fixtures/` holds them together.

## Errors and logs

- Browser: `handleOperationError(error, …)` from `@/lib/errors` reports to Sentry and shows a message.
- Convex: `recordError(ctx, source, operation, error)` from `convex/lib/errorRecording.ts`. `source` is `mutation`,
  `action`, `cron` or `webhook`.
- Convex logs through `createLogger("Name")`.
- `toast` comes from `@/lib/toast`, which stays quiet while someone signs out.
- A log line never carries a case number, a receipt, an email or a typed search.

## Email

Send through `sendOrQueue`. A new kind of send takes its place in the ledger and the budgets
(`convex/lib/alertBudgets.ts`). Every email has a way out.

## Styling

- Tailwind 4 classes; colours, shadows and fonts are variables in `src/app/globals.css`
- Space Grotesk for headings, Inter for text, JetBrains Mono for numbers and codes
- Dark mode by class, through `next-themes`
- [`docs/DESIGN_SYSTEM.md`](../../v2/docs/DESIGN_SYSTEM.md) has the parts, the motion and the checks

WCAG 2.1 AA is the floor: 4.5:1 contrast, 44px targets, full keyboard use, reduced motion honoured.

## Copy in JSX

- JSX joins neighbouring elements with no space. Write `{" "}` between them, and inside every mapped item and table cell.
- Form and program names sit in `<KeepWhole>`, so H-1B never breaks at its hyphen.
- A figure typed into copy carries its date. DOL's current figures come from `<DolNow />`.
- No possessive on a name DOL prints.
- A signed-in part showing a client's detail carries `data-private`.

## Python scripts

- Type hints, f-strings and early returns
- `if __name__ == "__main__":` is the last thing in the file
- Fetch government pages through `scripts/lib_gov_data.py`, which respects robots.txt
- A run that stops at its own limit says so. A run that fails ends red

## Comments

Say why, and state the rule. A comment never names a person or quotes a conversation.

## Traps

- **Dense `??` chains:** the production minifier can drop variables. Use `||`, a ternary or steps.
- **`AbortSignal.any`** is missing in browsers we support.
- **`<table className="sr-only">`** doesn't hide; put the class on a wrapper.
- **A grid holding form controls** needs `grid-cols-1 [&>*]:min-w-0` on phones.
