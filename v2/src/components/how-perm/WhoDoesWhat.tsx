import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

const WHO = ["You", "Employer", "DOL", "USCIS or State"] as const;

/** A step, and what each party does in it: who acts (yellow) and who answers (blue); null where they do nothing. */
type Part = [word: string, kind: "acts" | "answers"] | null;

const STEPS: { name: string; parts: [Part, Part, Part, Part] }[] = [
  { name: "Wage request", parts: [null, ["Asks", "acts"], ["Answers", "answers"], null] },
  { name: "Recruitment", parts: [null, ["Advertises", "acts"], null, null] },
  { name: "PERM", parts: [null, ["Files", "acts"], ["Decides", "answers"], null] },
  { name: "I-140", parts: [null, ["Files", "acts"], null, ["Decides", "answers"]] },
  { name: "Visa wait", parts: [["Waits", "acts"], null, null, ["Sets the dates", "answers"]] },
  { name: "Green card", parts: [["Files", "acts"], null, null, ["Decides", "answers"]] },
];

/** Who does what, step by step. Every lit cell says its own word, so the colour is never the only signal. */
export function WhoDoesWhat() {
  return (
    <table className="w-full max-w-3xl table-fixed border-2 border-foreground text-left text-sm">
      <caption className="sr-only">Who does what at each step of the road to a green card</caption>
      <thead>
        <tr className="bg-muted">
          <th scope="col" className="w-[24%] border border-border px-1.5 py-2 font-heading font-bold sm:px-3">
            Step{" "}
          </th>
          {WHO.map((w) => (
            <th key={w} scope="col" className="border border-border px-1.5 py-2 text-center font-heading font-bold [overflow-wrap:anywhere] sm:px-3">
              <KeepWhole>{w}</KeepWhole>{" "}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {STEPS.map((s) => (
          <tr key={s.name}>
            <th scope="row" className="border border-border px-1.5 py-2 font-bold sm:px-3">
              <KeepWhole>{s.name}</KeepWhole>{" "}
            </th>
            {s.parts.map((p, i) => (
              <td
                key={WHO[i]}
                className={cn(
                  "border border-border px-1 py-3 text-center [overflow-wrap:anywhere] sm:px-3",
                  p?.[1] === "acts" && "bg-chart-yellow font-bold text-black",
                  p?.[1] === "answers" && "bg-chart-blue font-bold text-black",
                )}
              >
                {p ? p[0] : <span className="sr-only">Nothing</span>}{" "}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
