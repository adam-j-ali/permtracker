/**
 * Whether a person's own case asks for the job's description. A law firm's cases always could hold one; a person's own is
 * asked for it only once the Privacy Policy names it. The switch is the Convex env var OWN_JOB_DESCRIPTION_OPEN; anything
 * but "on" is off. A description the case already holds always shows.
 *
 * @module
 */
export function ownJobDescriptionOpen(): boolean {
  return process.env.OWN_JOB_DESCRIPTION_OPEN === "on";
}
