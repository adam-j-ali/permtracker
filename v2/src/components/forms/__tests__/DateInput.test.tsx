// @vitest-environment jsdom
/**
 * DateInput Component Tests
 *
 * Tests essential behavior:
 * - Renders date input and displays value
 * - onChange called when value changes
 * - Clear button shows/hides appropriately
 * - Error and disabled states work correctly
 * - Auto-calculated state indicator
 * - Accessibility attributes
 *
 * NOTE: Styling tests removed - CSS class assertions don't test behavior.
 * Visual styling verified via Storybook and manual QA.
 */

import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import { DateInput } from "../DateInput";

// Helper to get date input consistently
const getDateInput = () =>
  document.querySelector('input[type="date"]') as HTMLInputElement;

describe("DateInput", () => {
  describe("rendering", () => {
    it("renders date input with provided value", () => {
      renderWithProviders(
        <DateInput name="pwdFilingDate" value="2024-01-15" />
      );

      const input = getDateInput();
      expect(input).toBeInTheDocument();
      expect(input.value).toBe("2024-01-15");
    });

    it("calls onChange when value changes", async () => {
      const handleChange = vi.fn();
      const { user } = renderWithProviders(
        <DateInput name="pwdFilingDate" onChange={handleChange} />
      );

      const input = getDateInput();
      await user.type(input, "2024-01-15");

      expect(handleChange).toHaveBeenCalled();
    });
  });

  describe("clear button", () => {
    it("shows clear button when value is present", () => {
      renderWithProviders(
        <DateInput name="pwdFilingDate" value="2024-01-15" onClear={() => {}} />
      );

      const clearButton = screen.getByRole("button", { name: /clear/i });
      expect(clearButton).toBeInTheDocument();
    });

    it("hides clear button when no value", () => {
      renderWithProviders(
        <DateInput name="pwdFilingDate" value="" onClear={() => {}} />
      );

      const clearButton = screen.queryByRole("button", { name: /clear/i });
      expect(clearButton).not.toBeInTheDocument();
    });

    it("calls onClear when clear button clicked", async () => {
      const handleClear = vi.fn();
      const { user } = renderWithProviders(
        <DateInput
          name="pwdFilingDate"
          value="2024-01-15"
          onClear={handleClear}
        />
      );

      const clearButton = screen.getByRole("button", { name: /clear/i });
      await user.click(clearButton);

      expect(handleClear).toHaveBeenCalled();
    });
  });

  describe("error state", () => {
    it("has aria-invalid when error", () => {
      renderWithProviders(<DateInput name="pwdFilingDate" error />);

      const input = getDateInput();
      expect(input).toHaveAttribute("aria-invalid", "true");
    });
  });

  describe("auto-calculated state", () => {
    it("has auto-calculated data attribute when autoCalculated", () => {
      renderWithProviders(
        <DateInput name="pwdExpirationDate" autoCalculated />
      );

      const wrapper = document.querySelector('[data-auto-calculated="true"]');
      expect(wrapper).toBeInTheDocument();
    });
  });

  describe("calendar button", () => {
    it("opens the browser's picker", () => {
      renderWithProviders(<DateInput name="pwdFilingDate" value="" />);
      const input = getDateInput();
      const showPicker = vi.fn();
      Object.defineProperty(input, "showPicker", { value: showPicker, configurable: true });
      fireEvent.click(screen.getByRole("button", { name: "Open date picker" }));
      expect(showPicker).toHaveBeenCalledTimes(1);
    });

    it("puts the cursor in the box when the browser refuses the picker", () => {
      renderWithProviders(<DateInput name="pwdFilingDate" value="" />);
      const input = getDateInput();
      Object.defineProperty(input, "showPicker", {
        value: () => {
          throw new DOMException("Input showPicker() requires a user gesture.", "NotAllowedError");
        },
        configurable: true,
      });
      expect(() => fireEvent.click(screen.getByRole("button", { name: "Open date picker" }))).not.toThrow();
      expect(document.activeElement).toBe(input);
    });

    it("lets a tap on a touch screen go through to the date box, whose own tap opens the phone's picker", () => {
      // An iPhone opens its date wheel only for a tap on the box itself: a script's showPicker() or focus() from the
      // button did nothing there (227 rage clicks on the button in 30 days to Nov 23 2026, 215 of them on iOS). Under
      // a coarse pointer the button lets the tap through to the box beneath it; a mouse still gets the button.
      renderWithProviders(<DateInput value="" onChange={() => {}} />);
      const cal = screen.getByRole("button", { name: "Open date picker" });
      expect(cal.className.split(/\s+/)).toContain("pointer-coarse:pointer-events-none");
      // The icon stays where the eye looks for it, inside the box's own right edge.
      expect(cal.className).toContain("absolute");
    });

    it("keeps the clear button a button on a touch screen", () => {
      renderWithProviders(<DateInput value="2026-11-11" onChange={() => {}} onClear={() => {}} />);
      const clear = screen.getByRole("button", { name: "Clear date" });
      expect(clear.className).not.toContain("pointer-events-none");
    });
  });

  describe("disabled state", () => {
    it("can be disabled", () => {
      renderWithProviders(<DateInput name="pwdFilingDate" disabled />);

      const input = getDateInput();
      expect(input).toBeDisabled();
    });

    it("does not show clear button when disabled", () => {
      renderWithProviders(
        <DateInput
          name="pwdFilingDate"
          value="2024-01-15"
          disabled
          onClear={() => {}}
        />
      );

      const clearButton = screen.queryByRole("button", { name: /clear/i });
      expect(clearButton).not.toBeInTheDocument();
    });
  });

  describe("value handling", () => {
    it("preserves valid date value on blur", () => {
      const handleChange = vi.fn();
      renderWithProviders(
        <DateInput name="testDate" onChange={handleChange} />
      );

      const input = getDateInput();
      fireEvent.change(input, { target: { value: "2024-06-15" } });
      fireEvent.blur(input);

      expect(input.value).toBe("2024-06-15");
      expect(handleChange).toHaveBeenCalled();
    });

    it("syncs with external value changes", () => {
      const { rerender } = renderWithProviders(
        <DateInput name="testDate" value="2024-01-01" />
      );

      expect(getDateInput().value).toBe("2024-01-01");

      rerender(<DateInput name="testDate" value="2024-06-30" />);

      expect(getDateInput().value).toBe("2024-06-30");
    });

    it("keeps the last whole date while a part of it is typed again, and says a half-typed one isn't finished", () => {
      const onChange = vi.fn();
      renderWithProviders(<DateInput value="2026-12-07" onChange={onChange} data-testid="date-input" />);
      const input = screen.getByTestId("date-input") as HTMLInputElement;
      let half = true;
      Object.defineProperty(input, "validity", { get: () => ({ badInput: half }) });
      fireEvent.change(input, { target: { value: "" } });
      fireEvent.blur(input);
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent("This date isn’t finished");
      expect(input).toHaveAttribute("aria-invalid", "true");
      half = false;
      fireEvent.change(input, { target: { value: "2026-12-09" } });
      expect(onChange).toHaveBeenCalledOnce();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("handles empty string from clearing", () => {
      const handleChange = vi.fn();
      renderWithProviders(
        <DateInput name="testDate" value="2024-01-01" onChange={handleChange} />
      );

      const input = getDateInput();
      fireEvent.change(input, { target: { value: "" } });

      expect(handleChange).toHaveBeenCalled();
    });
  });

  describe("accessibility", () => {
    it("has name attribute", () => {
      renderWithProviders(<DateInput name="pwdFilingDate" />);

      const input = getDateInput();
      expect(input).toHaveAttribute("name", "pwdFilingDate");
    });

    it("can have aria-describedby for hints", () => {
      renderWithProviders(
        <DateInput name="pwdFilingDate" aria-describedby="hint-text" />
      );

      const input = getDateInput();
      expect(input).toHaveAttribute("aria-describedby", "hint-text");
    });
  });
});

describe("DateInput before its script starts", () => {
  // A visitor on a slow load types a date into the server-rendered box; React then hydrates over it. The box
  // must pass that date on, or it shows a date nothing answers (found Oct 25 2026 on the timeline calculator).
  async function hydrateWithTyped(typed: string, value = "") {
    const { renderToString } = await import("react-dom/server");
    const { hydrateRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const onChange = vi.fn();
    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(<DateInput id="d" value={value} onChange={onChange} />);
    (container.querySelector("input") as HTMLInputElement).value = typed;
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, <DateInput id="d" value={value} onChange={onChange} />);
    });
    await act(async () => root?.unmount());
    container.remove();
    return onChange;
  }

  it("passes on a complete date typed before hydration", async () => {
    const onChange = await hydrateWithTyped("2026-08-26");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0].target.value).toBe("2026-08-26");
  });

  it("does nothing when the box holds what the page already has, or nothing", async () => {
    expect(await hydrateWithTyped("2026-08-26", "2026-08-26")).not.toHaveBeenCalled();
    expect(await hydrateWithTyped("")).not.toHaveBeenCalled();
  });
});

describe("DateInput reading a pasted date", () => {
  function paste(input: HTMLInputElement, text: string) {
    fireEvent.paste(input, { clipboardData: { getData: () => text } });
  }

  it("reads a date written out in words into the box and passes it on", () => {
    // Arrange
    const onChange = vi.fn();
    renderWithProviders(<DateInput name="d" onChange={onChange} />);
    const input = getDateInput();
    // Act
    paste(input, "March 15, 2025");
    // Assert
    expect(input.value).toBe("2025-03-15");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0].target.value).toBe("2025-03-15");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reads a US slash date the same way", () => {
    // Arrange
    const onChange = vi.fn();
    renderWithProviders(<DateInput name="d" onChange={onChange} />);
    // Act
    paste(getDateInput(), "3/5/2025");
    // Assert
    expect(onChange.mock.calls[0]![0].target.value).toBe("2025-03-05");
  });

  it("says when it can't read the paste, names the message on the box, and clears it on the next change", () => {
    // Arrange
    const onChange = vi.fn();
    renderWithProviders(<DateInput name="d" onChange={onChange} aria-describedby="hint" />);
    const input = getDateInput();
    // Act
    paste(input, "next Tuesday");
    // Assert
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn’t read that date");
    expect(onChange).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-describedby")).toBe(`hint ${alert.id}`);
    // Act
    fireEvent.change(input, { target: { value: "2025-01-02" } });
    // Assert
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(input.getAttribute("aria-describedby")).toBe("hint");
  });

  it("leaves an empty paste alone", () => {
    // Arrange
    const onChange = vi.fn();
    renderWithProviders(<DateInput name="d" onChange={onChange} />);
    // Act
    paste(getDateInput(), "");
    // Assert
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("the date box's buttons are full-height targets", () => {
  it("makes the calendar button the box's whole height, 44px square when it stands alone", () => {
    renderWithProviders(<DateInput value="" onChange={() => {}} />);

    const cal = screen.getByRole("button", { name: "Open date picker" });
    expect(cal.className).toContain("h-11");
    expect(cal.className).toContain("w-11");
    expect(cal.className).toContain("right-0");
  });

  it("splits the box's last 64px between the calendar and the clear button, each as tall as the box", () => {
    renderWithProviders(<DateInput value="2026-11-11" onChange={() => {}} onClear={() => {}} />);

    const cal = screen.getByRole("button", { name: "Open date picker" });
    const clear = screen.getByRole("button", { name: "Clear date" });
    for (const b of [cal, clear]) {
      expect(b.className).toContain("h-11");
      expect(b.className).toContain("w-8");
    }
    // Side by side, never one over the other: the clear button at the edge, the calendar 32px in.
    expect(clear.className).toContain("right-0");
    expect(cal.className).toContain("right-8");
  });

  describe("a Sunday-only box", () => {
    // The box takes every seventh day from its earliest one, so that day has to be a Sunday.
    it("takes any Sunday with no earliest day set, one years back too, and no other day", () => {
      const { rerender } = renderWithProviders(<DateInput name="sundayAdFirstDate" sundayOnly value="2024-03-10" />);
      expect(getDateInput().validity.valid).toBe(true);
      rerender(<DateInput name="sundayAdFirstDate" sundayOnly value="2024-03-11" />);
      expect(getDateInput().validity.stepMismatch).toBe(true);
    });

    it("moves an earliest day up to its Sunday, over a year's end", () => {
      renderWithProviders(<DateInput name="sundayAdFirstDate" sundayOnly minDate="2026-12-29" />);
      expect(getDateInput().min).toBe("2027-01-03");
    });
  });
});
