/** The families /v1/uscis/figures answers, one a call. A plain list, so the schema, the assistant and the read agree. */
export const QUARTERLY_FAMILIES = [
  "daca_active",
  "daca_requests",
  "tps",
  "u_visa",
  "t_visa",
  "vawa",
  "sij",
  "sij_timing",
  "waivers",
  "eb5_i526",
  "eb5_i526e",
] as const;

export type QuarterlyFamily = (typeof QUARTERLY_FAMILIES)[number];
