import type { Growth, JoinWeek } from "@convex/lib/growthShape";
import { daysEnding, peopleChange, sumOf } from "@/lib/admin/growth";
import { formatMonthDay } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { Change } from "./Change";
import { GroupedTable } from "./GroupedTable";
import { Part } from "./Part";
import { changeWords } from "./words";

/** The figures kept about accounts as they stand now (`getAdminDashboardData`). */
export interface AccountStanding {
  activeUsers: number;
  usersWithCases: number;
  practiceUsers?: number;
  activePracticeUsers?: number;
  ownCaseUsers?: number;
  pendingDeletion: number;
  deletedUsers: number;
}

function Tile({ label, value, note, change, upIsBad }: { label: string; value: number | null | undefined; note?: string; change?: ReturnType<typeof changeWords>; upIsBad?: boolean }) {
  return (
    <li className="border-2 border-border bg-card p-3">
      <span className="block text-sm font-bold">{label}</span>{" "}
      <span className="block font-heading text-3xl font-bold tabular-nums">{value === null || value === undefined ? "Not read" : formatInt(value)}</span>{" "}
      {note ? <span className="block text-sm text-muted-foreground">{note}</span> : null}{" "}
      {change ? <Change words={change.words} direction={change.direction} upIsBad={upIsBad} className="text-sm" /> : null}
    </li>
  );
}

const back = (n: number | null, joined: number) => (n === null ? "Too soon" : joined > 0 ? `${formatInt(n)} (${formatShareOf(n, joined)})` : "0");

const column = (label: string, of: (w: JoinWeek) => string) => ({ label, of: (w: JoinWeek) => <span className="min-[360px]:whitespace-nowrap">{of(w)}</span> });

const GROUPS = [
  { label: "Joined", columns: [column("Joined", (w) => formatInt(w.joined)), column("Attorney side", (w) => formatInt(w.practice))] },
  {
    label: "Came back",
    columns: [column("After a day", (w) => back(w.back1, w.joined)), column("After a week", (w) => back(w.back7, w.joined)), column("After a month", (w) => back(w.back30, w.joined))],
  },
  { label: "Saved a case", columns: [column("Saved a case", (w) => back(w.withCase, w.joined))] },
];

export function WhoComesBack({ growth, account }: { growth: Growth | undefined; account: AccountStanding }) {
  const people = growth ? peopleChange(growth, 7) : { now: null, before: null };
  const change = (key: "active7" | "active30" | "quiet30") =>
    people.now && people.before ? changeWords({ now: people.now[key], before: people.before[key] }, "a week ago", "") : undefined;
  const stopped = growth ? sumOf(daysEnding(growth, 7, 1), (d) => d.alerts.stopped) : null;
  const stoppedBefore = growth ? sumOf(daysEnding(growth, 7, 8), (d) => d.alerts.stopped) : null;
  const weeks = growth ? [...growth.weeks].sort((a, b) => b.week.localeCompare(a.week)) : [];
  return (
    <Part id="back-h" title="Who comes back">
      <ul className="grid grid-cols-2 gap-3 [&>*]:min-w-0 lg:grid-cols-4">
        <Tile label="Active in 7 days" value={people.now?.active7} change={change("active7")} />
        <Tile label="Active in 30 days" value={people.now?.active30 ?? account.activeUsers} change={change("active30")} />
        <Tile label="Quiet for 30 days" value={people.now?.quiet30} change={change("quiet30")} upIsBad />
        <Tile
          label="Alerts stopped in 7 days"
          value={stopped}
          note="Not counting receipt alerts."
          change={stopped === null || stoppedBefore === null ? undefined : changeWords({ now: stopped, before: stoppedBefore }, "the 7 days before", "")}
          upIsBad
        />
        <Tile
          label="Attorney side, active in 30 days"
          value={account.activePracticeUsers}
          note={account.practiceUsers === undefined ? undefined : `of ${formatInt(account.practiceUsers)} on the attorney side`}
        />
        <Tile label="Tracking their own case" value={account.ownCaseUsers} />
        <Tile label="Accounts with cases" value={account.usersWithCases} />
        <Tile label="Deleted accounts" value={account.deletedUsers} note={`${formatInt(account.pendingDeletion)} more waiting to be deleted`} />
      </ul>{" "}
      <h3 className="mt-6 text-base font-bold">By the week they joined</h3>{" "}
      {weeks.length === 0 ? (
        <p className="mt-2 text-base text-muted-foreground">Waiting for the first week of sign-ups.</p>
      ) : (
        <div className="mt-2">
          <GroupedTable
            label="Who came back, by the week they joined"
            first="Week of"
            noun="weeks"
            groups={GROUPS}
            rows={weeks.map((w) => ({ ...w, key: w.week }))}
            nameOf={(w) => <span className="whitespace-nowrap">{formatMonthDay(w.week)}</span>}
          />
        </div>
      )}
    </Part>
  );
}
