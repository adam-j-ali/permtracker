// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import Footer from "../Footer";
import { NOT_LEGAL_SERVICES, TRADE_NAME } from "@/lib/constants/about";
import { APP_FOOTER, FOOTER_COLUMNS, FOOTER_LEGAL } from "@/lib/siteMap";

/**
 * One footer component for the public site and the signed-in app (Oct 14
 * 2026): the same columns, sources and legal line for both, the app's with Help.
 * Every page, both audiences, says this isn't a law firm.
 */
describe("Footer", () => {
  for (const audience of ["public", "app"] as const) {
    it(`says this isn't a law firm, and whose site it is, for the ${audience} audience`, () => {
      renderWithProviders(<Footer year="2026" audience={audience} />);
      expect(screen.getByText(NOT_LEGAL_SERVICES)).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`© 2026 ${TRADE_NAME}`))).toBeInTheDocument();
    });

    it(`never offers sign in or sign up for the ${audience} audience (the header does that)`, () => {
      const { container } = renderWithProviders(<Footer year="2026" audience={audience} />);
      expect(container.querySelector('a[href="/login"]')).toBeNull();
      expect(container.querySelector('a[href="/signup"]')).toBeNull();
    });
  }

  it("lays the public footer out as its three columns and the legal line", () => {
    renderWithProviders(<Footer year="2026" />);
    for (const col of FOOTER_COLUMNS) {
      const nav = screen.getByRole("navigation", { name: col.title });
      for (const p of col.pages) expect(nav.querySelector(`a[href="${p.href}"]`), p.href).not.toBeNull();
    }
    const legal = screen.getByRole("navigation", { name: "Legal" });
    for (const p of FOOTER_LEGAL) expect(legal.querySelector(`a[href="${p.href}"]`), p.href).not.toBeNull();
    expect(screen.getByRole("link", { name: "PERM Tracker" })).toHaveAttribute("href", "/");
  });

  it("gives the signed-in app the public footer, with Help beside the legal pages", () => {
    renderWithProviders(<Footer year="2026" audience="app" />);
    for (const col of FOOTER_COLUMNS) {
      const nav = screen.getByRole("navigation", { name: col.title });
      for (const p of col.pages) expect(nav.querySelector(`a[href="${p.href}"]`), p.href).not.toBeNull();
    }
    const legal = screen.getByRole("navigation", { name: "Legal" });
    for (const p of [...APP_FOOTER, ...FOOTER_LEGAL]) expect(legal.querySelector(`a[href="${p.href}"]`), p.href).not.toBeNull();
  });
});
