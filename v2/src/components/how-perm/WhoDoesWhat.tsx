import { KeepWhole } from "@/components/ui/keep-whole";

/** Each step: who acts, and who answers. Null where nobody answers. */
const STEPS: { name: string; acts: [who: string, does: string]; answers: [who: string, does: string] | null }[] = [
  { name: "Wage request", acts: ["Employer", "asks"], answers: ["DOL", "sets the wage"] },
  { name: "Recruitment", acts: ["Employer", "advertises"], answers: null },
  { name: "PERM", acts: ["Employer", "files"], answers: ["DOL", "decides"] },
  { name: "I-140", acts: ["Employer", "files"], answers: ["USCIS", "decides"] },
  { name: "Visa wait", acts: ["You", "wait"], answers: ["State", "sets the dates"] },
  { name: "Green card", acts: ["You", "file"], answers: ["USCIS or State", "decides"] },
];

function Part({ who, does }: { who: string; does: string }) {
  return (
    <>
      <b className="block">{who}</b> <span className="block">{does}</span>
    </>
  );
}

/** Who does what, step by step. Each cell says who and what, so the colour is never the only signal. */
export function WhoDoesWhat() {
  return (
    <table className="w-full max-w-2xl table-fixed border-2 border-foreground text-left text-base max-[359px]:text-sm [&_td]:max-[359px]:px-1.5 [&_th]:max-[359px]:px-1.5">
      <caption className="sr-only">Who acts and who answers at each step of the road to a green card</caption>
      <thead>
        <tr className="bg-muted">
          <th scope="col" className="w-[38%] border border-border px-2 py-2 font-heading font-bold sm:px-3">
            Step{" "}
          </th>
          <th scope="col" className="border border-border px-2 py-2 font-heading font-bold sm:px-3">
            Who acts{" "}
          </th>
          <th scope="col" className="border border-border px-2 py-2 font-heading font-bold sm:px-3">
            Who answers{" "}
          </th>
        </tr>
      </thead>
      <tbody>
        {STEPS.map(({ name, acts, answers }) => (
          <tr key={name}>
            <th scope="row" className="border border-border px-2 py-2.5 font-bold sm:px-3">
              <KeepWhole>{name}</KeepWhole>{" "}
            </th>
            <td className="border border-border bg-chart-yellow px-2 py-2.5 text-black sm:px-3">
              <Part who={acts[0]} does={acts[1]} />{" "}
            </td>
            {answers ? (
              <td className="border border-border bg-chart-blue px-2 py-2.5 text-black sm:px-3">
                <Part who={answers[0]} does={answers[1]} />{" "}
              </td>
            ) : (
              <td className="border border-border px-2 py-2.5 text-muted-foreground sm:px-3">Nobody </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
