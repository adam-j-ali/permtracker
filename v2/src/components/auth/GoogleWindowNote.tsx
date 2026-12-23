/** Under the Google button while Google is open in its own window: where to look, and the way on without it. */
export function GoogleWindowNote({ waiting, onHere }: { waiting: boolean; onHere: () => void }) {
  return (
    <div className={waiting ? "text-center text-base leading-relaxed text-muted-foreground" : "sr-only"}>
      <p role="status">{waiting ? "Finish signing in with Google in the window that opened." : ""}</p>{" "}
      {waiting && (
        <button type="button" onClick={onHere} className="link inline-flex min-h-11 items-center font-semibold">
          Use this tab instead
        </button>
      )}
    </div>
  );
}
