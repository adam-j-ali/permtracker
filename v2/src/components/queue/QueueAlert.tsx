import { QueueAlertForm, type QueueAlertFormProps } from "@/components/queue/QueueAlertForm";
import { getPermLine } from "@/lib/db/permLine";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { currentMonthEastern } from "@/lib/dolFormat";
import { queueMonths } from "@/lib/queueMonths";
import { softFail } from "@/lib/softRead";

/** The DOL month alert on any page, with where each queue is now read here, so no page can offer it without its answer. */
export async function QueueAlert(props: Omit<QueueAlertFormProps, "newestMonth" | "at">) {
  const perm = !props.queue || props.queue === "perm";
  const [times, line] = await Promise.all([
    getProcessingTimes().catch(softFail("QueueAlert.getProcessingTimes", null)),
    perm ? getPermLine().catch(softFail("QueueAlert.getPermLine", null)) : null,
  ]);
  return <QueueAlertForm {...props} newestMonth={currentMonthEastern()} at={queueMonths(times, line)} />;
}
