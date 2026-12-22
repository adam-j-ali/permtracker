/**
 * The fixed choices a case's fields take, typed once for the case form and the person's own case page.
 */

/** The USCIS service centers an I-140 is decided at, as the case stores them. */
export const SERVICE_CENTER_CHOICES = [
  { value: "Texas", label: "Texas" },
  { value: "Nebraska", label: "Nebraska" },
  { value: "California", label: "California" },
  { value: "Vermont", label: "Vermont" },
  // Where USCIS has posted every I-140 time since September 2025, in place of the centers' own.
  { value: "SCOPS", label: "Service Center Operations (SCOPS)" },
] as const;

/** DOL's four wage levels, as the case stores them. */
export const WAGE_LEVEL_CHOICES = [
  { value: "Level I", label: "Level I" },
  { value: "Level II", label: "Level II" },
  { value: "Level III", label: "Level III" },
  { value: "Level IV", label: "Level IV" },
] as const;
