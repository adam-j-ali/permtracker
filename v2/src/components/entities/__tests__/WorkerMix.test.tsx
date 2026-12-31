import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { WorkerMix } from "../WorkerMix";

describe("WorkerMix", () => {
  it("renders nothing without any of the worker's fields", () => {
    const { container } = render(<WorkerMix facets={{}} subject="employer" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names its years and shows only the panels it has data for", () => {
    render(
      <WorkerMix
        subject="employer"
        facets={{
          citizenship: [{ key: "INDIA", label: "India", n: 120 }, { key: "CHINA", label: "China", n: 30 }],
          visa_class: [{ key: "H-1B", label: "H-1B", n: 140 }],
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Who they sponsored, FY2016 to FY2023");
    expect(screen.getByText("Country of citizenship")).toBeInTheDocument();
    expect(screen.getByText("Visa held when filed")).toBeInTheDocument();
    expect(screen.queryByText("Schools")).not.toBeInTheDocument();
    expect(screen.getByText("India")).toBeInTheDocument();
    expect(screen.getByText(/closed-year files/)).toBeInTheDocument();
  });

  it("opens the cases a recent country or visa counts, and links nothing the search can't find", () => {
    render(
      <WorkerMix
        subject="employer"
        facets={{ education: [{ key: "Master's", label: "Master's", n: 9 }] }}
        recent={{
          years: "FY2024 to FY2026",
          cases: "/case-search?programs=perm&employer=acme",
          facets: {
            citizenship: [{ key: "COTE D'IVOIRE", label: "Côte d'Ivoire", n: 12 }],
            visa_class: [{ key: "H-1B", label: "H-1B", n: 14 }, { key: "", label: "Not stated", n: 2 }],
            major: [{ key: "LAW", label: "Law", n: 3 }],
          },
        }}
      />,
    );
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/case-search?programs=perm&employer=acme&country=COTE+D%27IVOIRE",
      "/case-search?programs=perm&employer=acme&visa=H-1B",
    ]);
  });

  it("titles an occupation's section by the jobs, not a sponsor", () => {
    render(<WorkerMix subject="occupation" facets={{ education: [{ key: "Master's", label: "Master's", n: 9 }] }} />);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Who filled these jobs, FY2016 to FY2023");
  });
});
