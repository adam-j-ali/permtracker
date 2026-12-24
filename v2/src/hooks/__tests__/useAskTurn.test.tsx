// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { someoneIsAsking, useAskTurn } from "../useAskTurn";

function Q({ name, wants = true, rank }: { name: string; wants?: boolean; rank?: number }) {
  const { marker, mine } = useAskTurn(wants, rank);
  if (!wants) return null;
  return (
    <>
      <span ref={marker} hidden />
      {mine ? <p>{name}</p> : null}
    </>
  );
}
const asked = (c: HTMLElement) => [...c.querySelectorAll("p")].map((p) => p.textContent);

describe("one question at a time on a page", () => {
  afterEach(cleanup);

  it("asks the first, then the next once it's answered, and none after", () => {
    const { container, rerender } = render(<div><Q name="a" /><Q name="b" /></div>);
    expect(asked(container)).toEqual(["a"]);
    rerender(<div><Q name="a" wants={false} /><Q name="b" /></div>);
    expect(asked(container)).toEqual(["b"]);
    rerender(<div><Q name="a" wants={false} /><Q name="b" wants={false} /></div>);
    expect(asked(container)).toEqual([]);
    expect(someoneIsAsking()).toBe(false);
  });

  it("the question the others depend on goes first, wherever it stands", () => {
    const { container } = render(<div><Q name="a" /><Q name="road" rank={0} /></div>);
    expect(asked(container)).toEqual(["road"]);
  });

  it("a question folded away doesn't hold the others back", () => {
    const real = Element.prototype.checkVisibility;
    Element.prototype.checkVisibility = function () {
      return this.closest("[data-folded]") === null;
    };
    const { container } = render(<div><div data-folded=""><Q name="a" /></div><Q name="b" /></div>);
    expect(asked(container)).toEqual(["b"]);
    Element.prototype.checkVisibility = real;
  });
});
