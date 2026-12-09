/**
 * The timing the extension's USCIS account reading follows, sent with every save's answer so it changes here, with no
 * new version of the extension. The extension holds it to its own limits (extension/src/uscis/reading.ts
 * `policyFrom`): this can make reading gentler on a person's account, never harder. Never more often than every four
 * hours, only within two hours of the person's own visit, and a refusal waits at least four hours, doubling.
 */
export const READING_POLICY = {
  refreshEveryHours: 4,
  liveWindowHours: 2,
  backoffMinHours: 4,
  backoffMaxHours: 72,
  staleAfterHours: 168,
} as const;
