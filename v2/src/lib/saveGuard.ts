/**
 * Whether leaving the page would drop something the person is saving. Convex's own question counts every request, the
 * app's housekeeping included, so a plain link could ask "Leave site?" over nothing; providers.tsx turns it off and asks
 * through this instead.
 */
let housekeeping = 0;

/** Work nobody asked for (the activity ping, the sign-in record): leaving during it loses nothing. */
export function inBackground<T>(work: Promise<T>): Promise<T> {
  housekeeping += 1;
  return work.finally(() => {
    housekeeping -= 1;
  });
}

export function isSaving(state: { inflightMutations: number; inflightActions: number }): boolean {
  return state.inflightMutations + state.inflightActions > housekeeping;
}
