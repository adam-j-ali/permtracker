import type { ReceiptLine } from "@/lib/receiptStages";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";

/**
 * A receipt's place on its form's road as one line: a stop for each stage, filled to where the case is, with the newest
 * step's name on a marker in the status colours. The full history, by date, is under it (ReceiptRoad).
 */
export function ReceiptStages({ line, className = "" }: { line: ReceiptLine; className?: string }) {
  const tint = SAMPLE_GROUP_TINT[line.grp] ?? "flat";
  const pct = line.at * 100;
  // The marker hangs from its own edge at the two ends, so it never leaves the card.
  const hang = pct < 20 ? "left-0" : pct > 80 ? "right-0" : "left-1/2 -translate-x-1/2";
  const unseen = line.stages.some((s) => s.state === "unseen");
  const interview = line.stages.some((s) => s.key === "interview" && s.state === "ahead");
  return (
    <div className={className}>
      <div role="img" aria-label={`${line.said}. `} className="max-w-xl px-2.5">
        <div className="relative h-11">
          <span className="absolute bottom-0 h-11 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${pct}%` }}>
            <span className={`absolute top-0 whitespace-nowrap border-2 border-foreground px-2.5 py-1 text-sm font-bold ${hang} ${CASE_STATUS_FILL[tint]}`}>{`${line.now} `}</span>
          </span>
        </div>
        <div className="relative h-5">
          <span className="absolute inset-x-0 top-1 h-3 border-2 border-foreground bg-card" />
          <span className="absolute left-0 top-1 h-3 bg-foreground" style={{ width: `${pct}%` }} />
          {line.stages.map((s, i) => (
            <span
              key={s.key}
              className={`absolute top-0 size-5 -translate-x-1/2 rounded-full border-2 border-foreground ${
                s.state === "seen" ? "bg-foreground" : s.state === "unseen" ? "border-dashed bg-card" : "bg-card"
              }`}
              style={{ left: `${(100 * i) / (line.stages.length - 1)}%` }}
            />
          ))}
        </div>
        <div className="relative mt-2 h-5 text-sm">
          {line.stages.map((s, i) => {
            const last = line.stages.length - 1;
            const place = i === 0 ? "-left-2.5" : i === last ? "-right-2.5" : "-translate-x-1/2 max-[359px]:hidden";
            return (
              <span
                key={s.key}
                className={`absolute whitespace-nowrap ${place} ${s.state === "ahead" ? "text-muted-foreground" : "font-semibold"}`}
                style={i === 0 || i === last ? undefined : { left: `${(100 * i) / last}%` }}
              >
                {`${s.label} `}
              </span>
            );
          })}
        </div>
      </div>
      {unseen || interview ? (
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {[unseen ? "A dashed stop is one we didn't see: some cases skip it, and some passed it before we first looked." : "", interview ? "USCIS doesn't interview every case." : ""].filter(Boolean).join(" ")}
        </p>
      ) : null}
    </div>
  );
}
