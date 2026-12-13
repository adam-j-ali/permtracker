import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { WAITING_HOME_NAME, WAITING_NAV_LINKS } from "@/lib/constants/navigation";

const read = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

// One page, one name (Nov 24 2026): the waiting side's home is named the same in the menu, its heading, the browser
// tab, the breadcrumbs back to it, and the welcome email's button.
describe("the waiting side's home has one name", () => {
  it("is the menu's name, its heading, its tab and every breadcrumb back to it", () => {
    expect(WAITING_HOME_NAME).toBe("Your journey");
    expect(WAITING_NAV_LINKS[0]).toEqual({ href: "/dashboard", label: WAITING_HOME_NAME });
    expect(read("components/greenCard/WaitingHome.tsx")).toContain(">{WAITING_HOME_NAME}</h1>");
    expect(read("app/(authenticated)/dashboard/DashboardPageClient.tsx")).toContain("document.title = `${WAITING_HOME_NAME} | PERM Tracker`");
    expect(read("app/(authenticated)/cases/new/NewCaseHeading.tsx")).toContain('{ href: "/dashboard", label: WAITING_HOME_NAME }');
  });

  it("is the welcome email's button for the waiting side", () => {
    expect(read("emails/WelcomeEmail.tsx")).toContain('cta: "Open your journey",');
  });

  it("is never a second name on a link back to it", () => {
    const crumbs = read("app/(authenticated)/cases/new/NewCaseHeading.tsx");
    expect(crumbs).not.toMatch(/href: "\/dashboard", label: "Your green card"/);
  });
});
