import { describe, expect, it } from "vitest";

import { MONTH_FORMS, consulateKey, monthTarget } from "../lib/monthAlerts";

describe("a followed month's email subject", () => {
  it("names the month and the place whole, in 78 characters", () => {
    expect(monthTarget(consulateKey("immediate", "ciudad-juarez"))!.subject("2026-09")).toBe("NVC has reached September 2026 for Ciudad Juarez");
    for (const key of [...MONTH_FORMS, consulateKey("employment", "port-au-prince")]) {
      const subject = monthTarget(key)!.subject("2026-09");
      expect(subject.length).toBeLessThanOrEqual(78);
      expect(subject).toContain("September 2026");
    }
  });
});
