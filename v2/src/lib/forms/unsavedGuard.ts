/**
 * One question before a person loses typed work, for a way out that isn't a link or Back: signing out by hand. The form
 * on screen registers its own dialog while it holds unsaved changes (useUnsavedChanges); with none, the way out is open.
 */
type Ask = (leave: () => void) => void;

const guards: Ask[] = [];

/** Registers the form's dialog; the answer takes it away again. */
export function guardUnsaved(ask: Ask): () => void {
  guards.push(ask);
  return () => {
    const at = guards.lastIndexOf(ask);
    if (at >= 0) guards.splice(at, 1);
  };
}

/** Leaves at once, or after the form on screen has asked and the person chose to leave. */
export function afterUnsavedWork(leave: () => void): void {
  const ask = guards.at(-1);
  if (ask) ask(leave);
  else leave();
}
