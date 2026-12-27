/** A made-up value for every column of a case, read from the schema, for tests that hold "every field" to a rule. */
import schema from "../convex/schema";

/** What a column's validator says of itself, as far as making a value for it goes. */
type Shape = { kind: string; value?: unknown; fields?: Record<string, Shape>; element?: Shape; members?: Shape[] };

/** Fields whose text is read, not only kept: a made-up word would be refused, so each has a value that means something. */
const WRITTEN: Record<string, unknown> = {
  additionalRecruitmentStartDate: "2026-03-02",
  additionalRecruitmentEndDate: "2026-03-20",
  jobOrderStartDate: "2026-03-02",
  jobOrderEndDate: "2026-04-06",
  noticeOfFilingStartDate: "2026-03-02",
  noticeOfFilingEndDate: "2026-03-20",
  sundayAdFirstDate: "2026-03-08",
  sundayAdSecondDate: "2026-03-15",
  pwdDeterminationDate: "2026-02-02",
  pwdExpirationDate: "2026-06-30",
  eta9089CertificationDate: "2026-07-01",
  eta9089ExpirationDate: "2026-12-27",
  socCode: "15-1252",
};

/** One value for a field, with every optional part of it filled in. */
function sample(shape: Shape, field: string): unknown {
  if (field in WRITTEN) return WRITTEN[field];
  switch (shape.kind) {
    case "string":
      return /date$|due|received|submitted/i.test(field) ? "2026-05-04" : `kept ${field}`;
    case "id":
      return `id ${field}`;
    case "float64":
      return 7;
    case "boolean":
      return true;
    case "literal":
      return shape.value;
    case "union":
      return sample(shape.members![0]!, field);
    case "array":
      return [sample(shape.element!, field)];
    case "object":
      return Object.fromEntries(Object.entries(shape.fields!).map(([k, f]) => [k, sample(f, k)]));
    case "record":
      return {};
    default:
      throw new Error(`No sample for ${field} (${shape.kind})`);
  }
}

/** A value for each of the fields given, but those in `leave`. */
export const samplesOf = (fields: Record<string, unknown>, leave: readonly string[] = []): Record<string, unknown> =>
  Object.fromEntries(Object.entries(fields).filter(([k]) => !leave.includes(k)).map(([k, f]) => [k, sample(f as Shape, k)]));

/** The cases table's columns, by name, each with its validator. */
export const CASE_COLUMNS = schema.tables.cases.validator.fields as unknown as Record<string, unknown>;
