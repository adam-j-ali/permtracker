import { useEffect, useRef, type RefObject } from "react";

/**
 * Pressing Edit on a person's own case brings them to the part that holds what they can change, and the keyboard with
 * it. `editing` counts the presses (0 for none), so a second press comes back to it. The heading takes the returned
 * ref and `tabIndex={-1}`.
 */
export function useEditJump(editing: number): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (editing === 0) return;
    heading.current?.scrollIntoView({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [editing]);
  return heading;
}
