import { describe, expect, it } from "vitest";

import { quizAnswerRows } from "../quizResults";

describe("which answers a finished quiz adds to the counts", () => {
  it("counts each answer on its own, and every statement ticked", () => {
    expect(quizAnswerRows({ sponsor: "employer", job: "bachelors", qualification: "bachelors5", statements: ["exceptional", "nationalInterest"] })).toEqual([
      { step: "sponsor", choice: "employer" },
      { step: "job", choice: "bachelors" },
      { step: "qualification", choice: "bachelors5" },
      { step: "statement", choice: "exceptional" },
      { step: "statement", choice: "nationalInterest" },
    ]);
  });

  it("counts the job question as not asked without an employer, and a blank statements screen as none", () => {
    expect(quizAnswerRows({ sponsor: "self", qualification: "advanced", statements: [] })).toEqual([
      { step: "sponsor", choice: "self" },
      { step: "job", choice: "not asked" },
      { step: "qualification", choice: "advanced" },
      { step: "statement", choice: "none" },
    ]);
  });

  it("counts nothing when any answer isn't one the quiz offers", () => {
    expect(quizAnswerRows({ sponsor: "someone", qualification: "advanced", statements: [] })).toBeNull();
    expect(quizAnswerRows({ sponsor: "employer", job: "phd", qualification: "advanced", statements: [] })).toBeNull();
    expect(quizAnswerRows({ sponsor: "employer", qualification: "advanced", statements: [] })).toBeNull();
    expect(quizAnswerRows({ sponsor: "self", job: "advanced", qualification: "advanced", statements: [] })).toBeNull();
    expect(quizAnswerRows({ sponsor: "self", qualification: "advanced", statements: ["acclaim", "acclaim"] })).toBeNull();
    expect(quizAnswerRows({ sponsor: "self", qualification: "advanced", statements: ["a name"] })).toBeNull();
    expect(quizAnswerRows({ sponsor: "self", qualification: "advanced", statements: ["none"] })).toBeNull();
  });
});
