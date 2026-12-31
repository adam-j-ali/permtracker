import { KeepWhole } from "@/components/ui/keep-whole";
import { deadlineLine, type RoadDeadline } from "@/lib/greenCard/doNow";

/** Every deadline still ahead on a person's own case, first on its page and on the page's opening. */
export function ToDoNow({ deadlines, today }: { deadlines: readonly RoadDeadline[]; today: string }) {
  return deadlines.length > 0 ? (
    <div className="object object-todo p-5 sm:p-6">
      <h3 className="font-heading text-lg font-bold">To do now</h3>{" "}
      <ul className="mt-2 space-y-1">
        {deadlines.map((d) => (
          <li key={`${d.what}-${d.due}`} className="text-base font-semibold">
            <KeepWhole>{deadlineLine(d, today)}</KeepWhole>
          </li>
        ))}
      </ul>
    </div>
  ) : null;
}
