import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";

import { renderWithProviders } from "../../../../test-utils/render-utils";

import SettingsLayout, { NAV_ITEMS, WAITING_NAV_ITEMS } from "../SettingsLayout";
import { SettingsUnsavedChangesProvider } from "../SettingsUnsavedChangesContext";

function renderMenu(items?: typeof NAV_ITEMS, onSectionChange = vi.fn()) {
  renderWithProviders(
    <SettingsUnsavedChangesProvider>
      <SettingsLayout items={items} activeSection="profile" onSectionChange={onSectionChange}>
        <p>content</p>
      </SettingsLayout>
    </SettingsUnsavedChangesProvider>,
  );
  return onSectionChange;
}

const labels = () => screen.getAllByRole("tab").map((t) => t.textContent?.trim());

describe("the Settings menu", () => {
  it("gives the USCIS account its own section, before the developer tools", () => {
    renderMenu();
    expect(labels()).toEqual(["Profile", "Case numbers", "Notifications", "Quiet hours", "Calendar sync", "Auto-close", "Your team", "USCIS account", "API keys", "Support"]);
  });

  it("puts what someone waiting on their own case reaches for first, and names the developer tools as such", () => {
    renderMenu(WAITING_NAV_ITEMS);
    expect(labels()).toEqual(["Profile", "Your numbers", "Notifications", "USCIS account", "Calendar sync", "Quiet hours", "Your team", "For developers", "Support"]);
  });

  it("leaves only auto-close, which is about clients' cases, out of the waiting side's menu", () => {
    expect(WAITING_NAV_ITEMS.map((i) => i.id).sort()).toEqual(NAV_ITEMS.map((i) => i.id).filter((id) => id !== "auto-close").sort());
  });

  it("moves along the menu it was given with the arrow keys", () => {
    const onChange = renderMenu(WAITING_NAV_ITEMS);
    fireEvent.keyDown(screen.getByRole("tab", { name: "Profile" }), { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith("support");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Notifications" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("uscis-account");
  });
});
