import { keepWhole } from "@/components/ui/keep-whole";
import { PostedHistory } from "@/components/uscis/PostedHistory";
import type { PostedLine } from "@/lib/postedHistory";

/**
 * One posted row's line on a form page: what the line is, its newest figure and how that moved over a year, then the
 * line itself (src/lib/postedHistory.ts words all three). Plain markup: the page draws it on the server where there's
 * nothing to pick, and the chooser (PostedHistoryPicker) draws it for the row picked.
 */
export function PostedLineFigure({ line }: { line: PostedLine }) {
  return (
    <div>
      <p className="text-base font-semibold leading-relaxed">{keepWhole(line.label)}</p>{" "}
      <p className="mt-1 text-base leading-relaxed">{keepWhole(line.now)}</p>{" "}
      <div className="mt-2">
        <PostedHistory
          label={line.label}
          series={[
            {
              form: line.form,
              subtype: line.subtype,
              office: line.office,
              label: null,
              officeLabel: null,
              points: line.points,
              name: line.name,
            },
          ]}
        />
      </div>
    </div>
  );
}
