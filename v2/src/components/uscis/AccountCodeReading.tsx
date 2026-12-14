import { keepWhole } from "@/components/ui/keep-whole";
import { sourceLead, type AccountCodeInfo } from "@/lib/uscis/accountCodes";

/**
 * One code's full reading, the same wherever a code is explained (the account reader's results, the list of every
 * code): where its meaning comes from, the meaning in plain words, what people's own updates show around it, what to
 * do, and any caution. Block lines, so no two sentences ever run together; form names in the table's words (I-89,
 * I-90) stay whole.
 */
export function AccountCodeReading({ info }: { info: AccountCodeInfo }) {
  return (
    <>
      <p className="m-0">
        <span className="font-semibold">{keepWhole(sourceLead(info))}</span>{" "}
        {info.meaning ? <span>{keepWhole(info.meaning)}</span> : null}
      </p>{" "}
      {info.seen ? <p className="m-0 mt-1">{keepWhole(info.seen)}</p> : null}{" "}
      {info.todo ? (
        <p className="m-0 mt-1">
          <span className="font-semibold">What to do:</span>{" "}
          {keepWhole(info.todo)}
        </p>
      ) : null}{" "}
      {info.caution ? <p className="m-0 mt-1 text-muted-foreground">{keepWhole(info.caution)}</p> : null}
    </>
  );
}
