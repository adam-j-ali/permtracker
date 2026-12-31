/** The event a page's own address change announces: pagers and searches listen for it beside the back button. */
export const PAGE_CHANGE = "pt:pagechange";

/** A `useSyncExternalStore` subscription to a set of window events. Call it once, at module level. */
export function onWindowEvents(...events: string[]): (onChange: () => void) => () => void {
  return (onChange) => {
    for (const event of events) window.addEventListener(event, onChange);
    return () => {
      for (const event of events) window.removeEventListener(event, onChange);
    };
  };
}
