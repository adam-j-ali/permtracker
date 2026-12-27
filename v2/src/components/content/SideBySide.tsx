import type { ReactNode } from "react";

import { ArticleFigure, TINT_ICON } from "@/components/content/ArticleFigure";
import { BoldPicture } from "@/components/ui/bold-picture";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";
import { CASE_STATUS_FILL, type CaseStatusTint } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

export interface Side {
  name: string;
  /** Under the name: when it applies, or whose it is. */
  sub?: string;
  picture?: BoldPictureName;
}

/** One side's answer, plain or coloured by what it means for the reader. */
export type SideCell = ReactNode | { text: ReactNode; tint: CaseStatusTint };

export interface SideRow {
  /** What the row compares: "Title", "Wage floor". */
  what: string;
  cells: readonly SideCell[];
}

const isTinted = (cell: SideCell): cell is { text: ReactNode; tint: CaseStatusTint } => typeof cell === "object" && cell !== null && "tint" in cell;

/**
 * Two or three things compared, in columns that stay side by side on a phone: each row's subject runs across, and the
 * answers sit under it, one a column. For short answers; a table of sentences is ComparisonTable, which stacks.
 */
export function SideBySide({ sides, rows, title, note }: { sides: readonly Side[]; rows: readonly SideRow[]; title?: string; note?: ReactNode }) {
  return (
    <ArticleFigure title={title} note={note}>
      {/* The article's own table rules are unlayered, so what differs here is marked important. */}
      <table className="m-0! w-full table-fixed border-2 border-foreground text-base!">
        <thead>
          <tr>
            {sides.map((s) => (
              <th key={s.name} scope="col" className="border-foreground! bg-card! p-0! text-left align-top text-base!">
                {s.picture ? <BoldPicture name={s.picture} flat className="mx-auto border-b-2 border-foreground p-2 [&>img]:mx-auto [&>img]:max-w-44" /> : null}{" "}
                <span className="block px-3 pt-2 font-heading font-bold leading-snug">{keepWhole(s.name)}</span>{" "}
                <span className="block px-3 pb-2 font-sans text-sm font-normal leading-snug text-soft">{s.sub ? keepWhole(s.sub) : null}</span>{" "}
              </th>
            ))}
          </tr>
        </thead>
        {rows.map((r) => (
          <tbody key={r.what}>
            <tr>
              <th scope="rowgroup" colSpan={sides.length} className="border-foreground! bg-muted px-3! py-1! text-left text-sm font-semibold text-soft">
                {keepWhole(r.what)}{" "}
              </th>
            </tr>
            <tr>
              {r.cells.map((cell, i) => {
                const tinted = isTinted(cell);
                const Mark = tinted ? TINT_ICON[cell.tint] : null;
                return (
                  <td key={sides[i]?.name ?? i} className={cn("border-foreground! px-3! py-2! align-top leading-snug", tinted && CASE_STATUS_FILL[cell.tint])}>
                    <span className="flex items-start gap-1.5 max-[374px]:flex-col max-[374px]:gap-0.5">
                      {Mark ? <Mark aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0" /> : null}
                      <span className="min-w-0">{keepWhole(tinted ? cell.text : cell)}</span>
                    </span>{" "}
                  </td>
                );
              })}
            </tr>
          </tbody>
        ))}
      </table>
    </ArticleFigure>
  );
}
