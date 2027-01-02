import { describe, expect, it } from "vitest";
import { canonicalize, digestJson } from "../src/core/canonical.js";
import { compilePlan } from "../src/core/plan.js";
import { evaluatePolicy, DEFAULT_POLICY } from "../src/core/policy.js";
import { PlanValidationError, PolicyConfigurationError } from "../src/core/errors.js";
import { createEmptyWorkbook, executeInMemory } from "../src/adapters/memory.js";
import { basePlan } from "./helpers.js";

function withOperation(operation: Record<string, unknown>) {
  return { ...basePlan(), operations: [{ sheet: "Data", id: "change", ...operation }] };
}

describe("direct JavaScript sparse arrays", () => {
  it("rejects holes instead of emitting invalid JSON or the digest of an empty array", () => {
    for (const invalid of [new Array(1), [1, , 2], { nested: [new Array(1)] }]) {
      expect(() => canonicalize(invalid)).toThrow(/sparse array/);
      expect(() => digestJson(invalid)).toThrow(/sparse array/);
    }
    expect(canonicalize([null, false, 0, ""])).toBe('[null,false,0,""]');
    expect(digestJson([null])).not.toBe(digestJson([]));
  });

  it.each([
    [{ ...basePlan(), operations: new Array(1) }, "invalid_operation", "operations[0]"],
    [withOperation({ kind: "write-range", range: "A1:A2", values: [["A"], ,] }),
      "matrix_empty", "operations[0].values[1]"],
    [withOperation({ kind: "write-range", range: "A1:B1", values: [[1, ,]] }),
      "invalid_cell_value", "operations[0].values[0][1]"],
    [withOperation({ kind: "write-formulas", range: "A1", formulas: [new Array(1)] }),
      "formula_not_explicit", "operations[0].formulas[0][0]"],
    [withOperation({ kind: "set-data-validation", range: "A1", rule: { kind: "list", values: new Array(1), allowBlank: false } }),
      "invalid_validation_rule", "operations[0].rule.values[0]"],
    [withOperation({ kind: "set-column-widths", widths: new Array(1) }),
      "invalid_column_width", "operations[0].widths[0]"],
  ])("rejects a hole with a stable validation issue", (plan, code, path) => {
    let failure: unknown;
    try { compilePlan(plan); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(PlanValidationError);
    expect((failure as PlanValidationError).details).toEqual(
      expect.arrayContaining([expect.objectContaining({ code, path })]),
    );
  });

  it("rejects missing policy allowlist entries", () => {
    expect(() => evaluatePolicy(basePlan(), { ...DEFAULT_POLICY, allowedSheets: new Array(1) }))
      .toThrow(PolicyConfigurationError);
  });

  it("rejects an inherited array index rather than treating it as a declared JSON item", () => {
    const array = new Array(1);
    Object.setPrototypeOf(array, Object.assign(Object.create(Array.prototype), { 0: "inherited" }));
    expect(() => canonicalize(array)).toThrow(/sparse array/);
    expect(() => compilePlan(withOperation({ kind: "write-range", range: "A1", values: [array] })))
      .toThrow(PlanValidationError);
  });

  it("rejects malformed apply without modifying caller-owned workbook state", () => {
    const workbook = createEmptyWorkbook("test-workbook");
    const original = JSON.stringify(workbook);
    const malformed = withOperation({ kind: "write-range", range: "A1:B1", values: [[1, ,]] });
    expect(() => executeInMemory(malformed as unknown as ReturnType<typeof basePlan>, workbook, { dryRun: false }))
      .toThrow(PlanValidationError);
    expect(JSON.stringify(workbook)).toBe(original);
  });

  it("preserves valid explicit blank cells and validation lists", () => {
    expect(compilePlan(withOperation({ kind: "write-range", range: "A1:B1", values: [[null, 0]] })).summary.touchedCellCount).toBe(2);
    expect(compilePlan(withOperation({ kind: "set-data-validation", range: "A1", rule: { kind: "list", values: [null, false, 0], allowBlank: true } })).summary.touchedCellCount).toBe(1);
  });
});
