import { keepWhole } from "@/components/ui/keep-whole";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { statusAnchor, USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";

/** The colour a status's kind wears everywhere. */
const mark = (status: string) => {
  const kind = USCIS_STATUS_GROUPS.find((g) => g.titles.includes(status))?.key ?? "other";
  return CASE_STATUS_MARK[SAMPLE_GROUP_TINT[kind] ?? "flat"];
};

/** One status as a box that goes to its own entry further down the page. */
function Stop({ status }: { status: string }) {
  return (
    <a
      href={`#${statusAnchor(status)}`}
      className="flex min-h-11 items-center gap-2 hover:bg-tint border-2 border-foreground bg-card px-3 py-1.5 text-base font-bold leading-snug"
    >
      <span aria-hidden="true" className={`block size-4 shrink-0 border-2 border-foreground ${mark(status)}`} />{" "}
      <span>{keepWhole(status)}</span>
    </a>
  );
}

/** The line down to the next step. */
const Down = () => <span aria-hidden="true" className="ml-6 block h-5 w-0.5 bg-foreground" />;

/**
 * The order a USCIS case's statuses usually come in, as a picture that branches: received, fingerprints, an interview,
 * then approved or denied, with a request for evidence off to the side. Drawn in HTML, so the words are its own text
 * alternative and keep their size on a phone. It names no share or day: the figures sit under each kind.
 */
export function StatusBranches() {
  return (
    <ol aria-label="The usual order of a USCIS case's statuses" className="mt-5 grid max-w-2xl grid-cols-1 [&>*]:min-w-0">
      <li>
        <p className="text-sm font-bold text-muted-foreground">1. USCIS receives it</p>{" "}
        <Stop status="Case Was Received and A Receipt Notice Was Sent" />{" "}
        <Down />
      </li>{" "}
      <li>
        <p className="text-sm font-bold text-muted-foreground">2. Fingerprints, on the forms that need them</p>{" "}
        <Stop status="Biometrics Appointment Was Scheduled" />{" "}
        <Down />{" "}
        <Stop status="Case Was Updated To Show Fingerprints Were Taken" />{" "}
        <Down />
      </li>{" "}
      <li>
        <p className="text-sm font-bold text-muted-foreground">If USCIS wants more, at any point before it decides</p>{" "}
        <div className="border-l-4 border-border pl-3">
          <Stop status="Request for Additional Evidence Was Sent" />{" "}
          <Down />{" "}
          <Stop status="Response To USCIS' Request For Evidence Was Received" />{" "}
          <p className="mt-1 text-sm text-soft">The case then goes back into line.</p>
        </div>{" "}
        <Down />
      </li>{" "}
      <li>
        <p className="text-sm font-bold text-muted-foreground">3. An interview, on the forms that have one</p>{" "}
        <Stop status="Interview Was Scheduled" />{" "}
        <Down />{" "}
        <Stop status="Interview Was Completed And My Case Must Be Reviewed" />{" "}
        <Down />
      </li>{" "}
      <li>
        <p className="text-sm font-bold text-muted-foreground">4. A decision, one of two ways</p>{" "}
        <ul aria-label="The two decisions" className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          <li>
            <Stop status="Case Was Approved" />{" "}
          </li>{" "}
          <li>
            <Stop status="Case Was Denied" />{" "}
          </li>
        </ul>
      </li>
    </ol>
  );
}
