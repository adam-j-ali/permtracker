# Testing Patterns

**Last checked:** 2026-12-23, against `vitest.config.ts`, `scripts/check.sh` and `test.yml`.
[`v2/TEST_README.md`](../../v2/TEST_README.md) is the working guide.

## At a glance

| Kind | Count | Runs with |
|---|---|---|
| Vitest files (`*.test.ts`, `*.test.tsx`) | 2,218 | `pnpm test:run` |
| Python script tests (`test_*.py`) | 280 | `pnpm check` |
| Playwright specs | 4 | `pnpm test:e2e` |
| Storybook stories | 83 files | `pnpm storybook` |

The suite's own baseline is in `v2/CLAUDE.md`: 2,054 files and 23,200 tests on Dec 22 2026.

## Which command

| When | Command |
|---|---|
| While coding | `pnpm test <path>` |
| Before a push | `pnpm check` |
| The whole suite | `pnpm test:run` |
| Browser flows | `pnpm test:e2e` |

`pnpm check` runs six steps: the typechecks, pyflakes, the script tests (14 at a time), the source audits, eslint on
changed files, and the whole suite shuffled. It takes about 75 seconds on an Apple M5 Pro.

**Locally the suite stops at the first failure** (`bail` is 1, and 5 in CI). Add `--bail=0` to see them all. A count
well below the baseline without a failure is a broken run.

## The five Vitest projects

| Project | Environment | Isolated | Covers |
|---|---|---|---|
| `unit` | happy-dom | no | `src/lib`, `src/hooks`, `convex/lib/perm`, `convex/lib/*.test.ts`, the extension, the SDK |
| `unit-isolated` | happy-dom | yes | The files in `ISOLATED_UNIT_FILES`, which mock shared modules |
| `components` | happy-dom | yes | `src/components`, `src/app`, `src/emails`, `test-utils` |
| `convex` | edge-runtime | yes | `convex/*.test.ts`, `convex/__tests__`, `convex/lib/__tests__` |
| `ssr` | node | yes | `*.ssr.test.*`: the HTML the server sends, with nothing mocked |

- The clock's timezone is pinned to `America/New_York`.
- Files in `unit` share modules, so one that mocks a shared module goes in `ISOLATED_UNIT_FILES`.
  `shared-pool-mocks.test.ts` fails on a new one that doesn't.
- `scripts/every_test_file_runs.mjs` fails on a test file no project includes.

## Setup files

- `vitest.setup.ts`: unmounts, clears browser storage and the address after each test, and mocks `next/navigation`'s
  hooks, `next-themes` and `motion/react`.
- `vitest.setup.convex.ts`: quiets the late scheduled jobs `convex-test` leaves running.

## Helpers in `test-utils/`

| File | Gives |
|---|---|
| `render-utils.tsx` | `renderWithProviders`, `mockUsePathname`, `mockUseRouter`, `mockUseQuery` |
| `convex.ts` | `createTestContext`, `createAuthenticatedContext`, `finishScheduledFunctions`, `resetRateLimit` |
| `convexSettle.ts` | Contexts whose scheduled work is finished before the test ends |
| `dashboard-fixtures.ts` | `createTestCase` and example cases by stage |
| `deadline-fixtures.ts`, `activity-fixtures.ts`, `ui-fixtures.ts` | Deadlines, activity, dashboard data |
| `timer-utils.ts` | Fake clocks |
| `pageReads.ts`, `sitePages.ts`, `pageSource.ts` | What each public page reads and links to |
| `text-content.ts` | Matching text split across elements |

## Patterns

A rule, tested against its calculator:

```ts
import { calculatePWDExpiration } from "@/lib/perm";

it("follows the determination date", () => {
  expect(calculatePWDExpiration("2026-05-01")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
```

Work out expected dates by reading the calculator and the regulation, never from memory.

A Convex function:

```ts
const t = createTestContext();
const user = await createAuthenticatedContext(t, "Test User");
const cases = await user.query(api.cases.list, {});
```

A component:

```tsx
renderWithProviders(<Button onClick={onSave}>Save</Button>);
await userEvent.click(screen.getByRole("button", { name: "Save" }));
expect(onSave).toHaveBeenCalledOnce();
```

A Python test is a plain program: it checks, prints and exits with an error when something fails.

## What gets a test

- **Yes:** dates, deadlines, money, privacy, who can see what, what gets sent, and how data is read or merged
- **Usually no:** copy, layout and small interface changes

Tests also hold rules across the whole tree, for example that every public page can be reached
(`every-page-reachable.test.ts`), that no name DOL prints gets a possessive (`no-possessive-on-names.test.ts`), and that
every stored table has a retention rule (`scripts/test_table_retention.py`).

## Continuous integration

`test.yml` runs on every push, in parts:

- **Typecheck and data scripts:** the typechecks, pyflakes, the script tests, the source audits
- **eslint:** the whole tree, and a warning fails
- **Vitest:** four parts, shuffled
- **Typecheck + Vitest:** the gate, green only when every part is

The deploy waits for it. `daily-monitor.yml` checks the live site each morning (`scripts/page_checks.py`): joined words,
content hidden until scripts run, headings, links, accessibility, phone widths and the Playwright flows.
`test_check_registry.py` fails when a check exists that nothing runs.

## Common failures

| Seen | Usually |
|---|---|
| Passes alone, fails in the suite | A mock or stored value leaking from another file; run with `--sequence.shuffle` and the printed seed |
| "Found multiple elements" | An earlier render still mounted |
| Fails near midnight | The code read the machine's clock instead of the Eastern day |
| Fails after the test ended | Scheduled Convex work; use `finishScheduledFunctions` |
| Every file fails to load | A Vitest cache shared between worktrees; each keeps its own `.vitest-cache` |

## Coverage

`pnpm test:coverage` writes `coverage/`. There are no thresholds and no workflow runs it.
