/**
 * The next step on the courts' and the judges' pages: the reader's own court or judge, found by name. A court's page
 * can be followed by email while that's open (CourtFollow), and the line says so only then.
 */
import { api } from "../../../convex/_generated/api";
import { CourtFindBox } from "./CourtFindBox";
import { queryStatic } from "@/lib/convexStatic";
import { CARD_TITLE } from "@/lib/pageTitle";
import { softFail } from "@/lib/softRead";
import { cn } from "@/lib/utils";

export async function CourtNextStep({ first, revalidate, className }: { first: "court" | "judge"; revalidate: number; className?: string }) {
  const follow = await queryStatic(api.employerAlerts.courtOpen, {}, revalidate).catch(softFail("CourtNextStep.courtOpen", false));
  return (
    <section aria-labelledby="your-court" className={cn("object p-5 sm:p-6", className)}>
      <h2 id="your-court" className={CARD_TITLE}>
        {first === "court" ? "Find your court or judge" : "Find your judge or court"}
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed text-soft">
        {first === "court" ? "Each court's page has its wait and how its cases ended." : "Each judge's page has how their decisions ended."}
        {follow ? " A court's page can also email you when its wait moves." : ""}
      </p>{" "}
      <CourtFindBox first={first} />
    </section>
  );
}
