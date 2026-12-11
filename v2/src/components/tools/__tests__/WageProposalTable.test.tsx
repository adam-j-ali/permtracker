import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { WageProposalTable } from "../WageProposalTable";
import type { LevelWage } from "@/lib/wageProposal";

// Software developers in the San Jose area, DOL's July 2026 to June 2027 series (read Nov 11 2026).
const SAN_JOSE: LevelWage[] = [
  { level: "I", hourly: 73.46, yearly: 152_797 },
  { level: "II", hourly: 89.94, yearly: 187_075 },
  { level: "III", hourly: 106.43, yearly: 221_374 },
  { level: "IV", hourly: 122.91, yearly: 255_653 },
];

const row = (level: string) => screen.getByRole("row", { name: new RegExp(`^Level ${level} `) });

describe("the final wage rule beside today's levels", () => {
  it("gives each level today's figure and what the final rule makes it, in dollars", () => {
    render(<WageProposalTable levels={SAN_JOSE} />);

    expect(within(row("I")).getByText("$152,797")).toBeInTheDocument();
    expect(within(row("I")).getByText("About $187,075")).toBeInTheDocument();
    expect(within(row("I")).getByText(/22% more: today's Level II/)).toBeInTheDocument();
    expect(within(row("II")).getByText("Above $221,374")).toBeInTheDocument();
    expect(within(row("II")).getByText(/18% more at least: today's Level III/)).toBeInTheDocument();
    expect(within(row("III")).getByText("Above $255,653")).toBeInTheDocument();
  });

  it("puts no dollar figure on the new Level IV: DOL publishes nothing that high", () => {
    render(<WageProposalTable levels={SAN_JOSE} />);

    expect(within(row("IV")).getByText(/Higher than today\. DOL publishes no figure that high yet\./)).toBeInTheDocument();
    expect(within(row("IV")).queryByText(/About|Above/)).toBeNull();
  });

  it("names each level's percentiles the way they're said", () => {
    render(<WageProposalTable levels={SAN_JOSE} />);

    expect(within(row("I")).getByText(/17th to 34th percentile/)).toBeInTheDocument();
    expect(within(row("II")).getByText(/34th to 52nd percentile/)).toBeInTheDocument();
    expect(within(row("IV")).getByText(/67th to 88th percentile/)).toBeInTheDocument();
  });

  it("names the final rule and the day its levels take effect", () => {
    render(<WageProposalTable levels={SAN_JOSE} />);

    expect(screen.getByText(/DOL's final rule moves all four levels up the pay scale/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Federal Register document 2026-25225" })).toHaveAttribute("href", "https://www.federalregister.gov/d/2026-25225");
    expect(screen.queryByText(/proposal would|aren't public yet|No final rule/)).toBeNull();
  });

  it("never says the new levels are in force before they take effect", () => {
    render(<WageProposalTable levels={SAN_JOSE} />);

    expect(screen.getByText(/The levels in force are today's until February 9, 2027\./)).toBeInTheDocument();
  });

  it("draws nothing for a row DOL printed with a level missing", () => {
    const { container } = render(<WageProposalTable levels={SAN_JOSE.slice(0, 3)} />);

    expect(container.firstChild).toBeNull();
  });
});
