import { chmod, mkdtemp, readFile, readdir, rm, stat, symlink, lstat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Xlsx } from "exceljs";
import { executeXlsx } from "../src/adapters/xlsx.js";
import { compilePlan } from "../src/core/plan.js";
import { explodeSnapshot } from "../src/core/snapshot.js";
import type { SheetPlan } from "../src/core/types.js";
import { compileGapMap } from "../src/modules/gap-map.js";
import { compileScaleBank } from "../src/modules/scale-bank.js";
import { basePlan } from "./helpers.js";

const fixedNow = (): string => "2026-08-23T00:00:00.000Z";
const directories: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function tempFile(name: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "opensheet-xlsx-"));
  directories.push(directory);
  return join(directory, name);
}

describe("xlsx adapter", () => {
  it("dry-run does not write a file", async () => {
    const outputPath = await tempFile("preview.xlsx");
    const compiled = compileScaleBank({
      module: "scale-bank",
      version: 1,
      workbook: "research-demo",
      constructs: [
        {
          code: "TRUST",
          name: "Trust",
          scale: { min: 1, max: 5 },
          items: [{ code: "TRUST1", text: "I trust this service." }],
        },
      ],
    });
    const result = await executeXlsx(compiled.plan, { outputPath, dryRun: true, now: fixedNow });
    expect(result.receipt.status).toBe("dry-run");
    await expect(stat(outputPath)).rejects.toThrow();
  });

  it.each([false, true])("predicts XLSX apply without modifying the workbook (existing input: %s)", async (existing) => {
    const outputPath = await tempFile("projected.xlsx");
    const inputPath = existing ? await tempFile("source.xlsx") : undefined;
    let sourceBytes: Buffer | undefined;
    if (inputPath) {
      const source = await executeXlsx(basePlan(), { outputPath: inputPath, dryRun: false, now: fixedNow });
      expect(source.receipt.status).toBe("applied");
      sourceBytes = await readFile(inputPath);
    }
    const opts = {
      outputPath,
      ...(inputPath ? { inputPath, allowedSheets: ["Data"] } : {}),
      now: fixedNow,
    };
    const plan: SheetPlan = {
      ...basePlan(),
      planId: "change-existing-score",
      operations: [
        { id: "ensure", kind: "ensure-sheet", sheet: "Data" },
        { id: "change", kind: "write-range", sheet: "Data", range: "B2", values: [[9]] },
      ],
    };

    const preview = await executeXlsx(plan, { ...opts, dryRun: true });
    expect(preview.receipt.status).toBe("dry-run");
    expect(preview.receipt.beforeDigest).toBe(preview.receipt.afterDigest);
    expect(preview.snapshot.sheets[0]?.cells.find((cell) => cell.address === "B2")?.value)
      .toBe(existing ? 5 : undefined);
    await expect(stat(outputPath)).rejects.toMatchObject({ code: "ENOENT" });

    const applied = await executeXlsx(plan, { ...opts, dryRun: false });
    expect(applied.receipt.status).toBe("applied");
    expect(applied.receipt.beforeDigest).toBe(preview.receipt.beforeDigest);
    expect(applied.snapshot.sheets[0]?.cells.find((cell) => cell.address === "B2")?.value).toBe(9);
    if (inputPath) expect(await readFile(inputPath)).toEqual(sourceBytes);

    expect(preview.receipt.projectedAfterDigest).not.toBe(preview.receipt.beforeDigest);
    expect(preview.receipt.projectedAfterDigest).toBe(applied.receipt.afterDigest);
  });

  it("writes a new workbook and keeps formula-like literals as values", async () => {
    const outputPath = await tempFile("literal.xlsx");
    const plan: SheetPlan = {
      ...basePlan(),
      target: { workbook: "test-workbook" },
      operations: [
        { id: "ensure", kind: "ensure-sheet", sheet: "Data" },
        {
          id: "write",
          kind: "write-range",
          sheet: "Data",
          range: "A1",
          values: [["=SUM(1)"]],
        },
      ],
    };
    const result = await executeXlsx(plan, { outputPath, dryRun: false, now: fixedNow });
    expect(result.receipt.status).toBe("applied");
    expect(result.snapshot.sheets[0]?.cells[0]).toEqual({
      address: "A1",
      kind: "value",
      value: "=SUM(1)",
    });
    const again = await executeXlsx(plan, { outputPath, dryRun: false, now: fixedNow });
    expect(again.receipt.status).toBe("blocked");
    expect(again.receipt.findings[0]?.code).toBe("overwrite_refused");
    expect(again.receipt.beforeDigest).toBe(result.receipt.afterDigest);
  });

  it("requires a state precondition before an explicit overwrite", async () => {
    const outputPath = await tempFile("overwrite.xlsx");
    const first = await executeXlsx(basePlan(), { outputPath, dryRun: false, now: fixedNow });
    const result = await executeXlsx(basePlan(), {
      inputPath: outputPath,
      outputPath,
      allowedSheets: ["Data"],
      overwrite: true,
      dryRun: false,
      now: fixedNow,
    });
    expect(first.receipt.status).toBe("applied");
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("overwrite_precondition_required");
  });

  function overwritePlan(): SheetPlan {
    return {
      ...basePlan(),
      planId: "replace-existing-score",
      operations: [{ id: "update", kind: "write-range", sheet: "Data", range: "B2", values: [[9]] }],
    };
  }

  it("preserves the existing output if an explicitly permitted overwrite fails during write", async () => {
    const outputPath = await tempFile("existing.xlsx");
    await executeXlsx(basePlan(), { outputPath, dryRun: false, now: fixedNow });
    const original = await readFile(outputPath);
    const ExcelJS = (await import("exceljs")).default;
    const proto = Object.getPrototypeOf(new ExcelJS.Workbook().xlsx) as Xlsx;
    vi.spyOn(proto, "writeFile").mockImplementationOnce(async (path) => {
      await writeFile(path, "partial archive");
      throw new Error("synthetic write failure");
    });

    const result = await executeXlsx(overwritePlan(), {
      inputPath: outputPath, outputPath, allowedSheets: ["Data"],
      overwrite: true, dryRun: false, now: fixedNow,
      preconditions: { sheetsMustExist: ["Data"] },
    });

    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("xlsx_write_failed");
    expect(await readFile(outputPath)).toEqual(original);
    expect(await readdir(dirname(outputPath))).toEqual(["existing.xlsx"]);
  });

  it("preserves the existing output when a staged XLSX round-trip does not match", async () => {
    const outputPath = await tempFile("existing.xlsx");
    await executeXlsx(basePlan(), { outputPath, dryRun: false, now: fixedNow });
    const original = await readFile(outputPath);
    const ExcelJS = (await import("exceljs")).default;
    const proto = Object.getPrototypeOf(new ExcelJS.Workbook().xlsx) as Xlsx;
    // Return a valid, but wrong, XLSX to exercise the actual read-back check.
    vi.spyOn(proto, "writeFile").mockImplementationOnce(async (path) => {
      await writeFile(path, original);
    });

    const result = await executeXlsx(overwritePlan(), {
      inputPath: outputPath, outputPath, allowedSheets: ["Data"],
      overwrite: true, dryRun: false, now: fixedNow,
      preconditions: { sheetsMustExist: ["Data"] },
    });

    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("readback_mismatch");
    expect(await readFile(outputPath)).toEqual(original);
    expect(await readdir(dirname(outputPath))).toEqual(["existing.xlsx"]);
  });

  it.each([false, true])("never clobbers a new destination created during write (overwrite: %s)", async (overwrite) => {
    const outputPath = await tempFile("raced.xlsx");
    const original = Buffer.from("file created by another writer");
    const ExcelJS = (await import("exceljs")).default;
    const proto = Object.getPrototypeOf(new ExcelJS.Workbook().xlsx) as Xlsx;
    const write = proto.writeFile;
    vi.spyOn(proto, "writeFile").mockImplementationOnce(async function (this: Xlsx, path) {
      await writeFile(outputPath, original, { flag: "wx" });
      return write.call(this, path);
    });

    const result = await executeXlsx(basePlan(), { outputPath, overwrite, dryRun: false, now: fixedNow });
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("overwrite_refused");
    expect(await readFile(outputPath)).toEqual(original);
    expect(await readdir(dirname(outputPath))).toEqual(["raced.xlsx"]);
  });

  it("does not authorize replacing a different existing workbook using input preconditions", async () => {
    const inputPath = await tempFile("source.xlsx");
    const outputPath = await tempFile("target.xlsx");
    await executeXlsx(basePlan(), { outputPath: inputPath, dryRun: false, now: fixedNow });
    await executeXlsx(basePlan(), { outputPath, dryRun: false, now: fixedNow });
    const originalInput = await readFile(inputPath);
    const originalOutput = await readFile(outputPath);
    const result = await executeXlsx(overwritePlan(), {
      inputPath, outputPath, allowedSheets: ["Data"],
      overwrite: true, dryRun: false, now: fixedNow,
      preconditions: { sheetsMustExist: ["Data"] },
    });
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("overwrite_input_required");
    expect(await readFile(inputPath)).toEqual(originalInput);
    expect(await readFile(outputPath)).toEqual(originalOutput);
  });

  it("does not replace an existing workbook changed during staging", async () => {
    const outputPath = await tempFile("existing.xlsx");
    await executeXlsx(basePlan(), { outputPath, dryRun: false, now: fixedNow });
    const changed = Buffer.from("a new file from another writer");
    const ExcelJS = (await import("exceljs")).default;
    const proto = Object.getPrototypeOf(new ExcelJS.Workbook().xlsx) as Xlsx;
    const write = proto.writeFile;
    vi.spyOn(proto, "writeFile").mockImplementationOnce(async function (this: Xlsx, path) {
      await writeFile(outputPath, changed);
      return write.call(this, path);
    });
    const result = await executeXlsx(overwritePlan(), {
      inputPath: outputPath, outputPath, allowedSheets: ["Data"],
      overwrite: true, dryRun: false, now: fixedNow,
      preconditions: { sheetsMustExist: ["Data"] },
    });
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("overwrite_refused");
    expect(await readFile(outputPath)).toEqual(changed);
    expect(await readdir(dirname(outputPath))).toEqual(["existing.xlsx"]);
  });

  it.skipIf(process.platform === "win32")("leaves a dangling destination symlink untouched", async () => {
    const outputPath = await tempFile("linked.xlsx");
    const missing = join(dirname(outputPath), "missing.xlsx");
    await symlink(missing, outputPath);
    const result = await executeXlsx(basePlan(), { outputPath, dryRun: false, overwrite: true, now: fixedNow });
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("overwrite_refused");
    expect((await lstat(outputPath)).isSymbolicLink()).toBe(true);
    await expect(stat(missing)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readdir(dirname(outputPath))).toEqual(["linked.xlsx"]);
  });

  it.skipIf(process.platform === "win32")("refuses overwriting a symlink even with input preconditions", async () => {
    const source = await tempFile("source.xlsx");
    const outputPath = join(dirname(source), "linked.xlsx");
    await executeXlsx(basePlan(), { outputPath: source, dryRun: false, now: fixedNow });
    const original = await readFile(source);
    await symlink(source, outputPath);
    const result = await executeXlsx(overwritePlan(), {
      inputPath: source, outputPath, allowedSheets: ["Data"],
      overwrite: true, dryRun: false, now: fixedNow,
      preconditions: { sheetsMustExist: ["Data"] },
    });
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("overwrite_input_required");
    expect((await lstat(outputPath)).isSymbolicLink()).toBe(true);
    expect(await readFile(source)).toEqual(original);
  });

  it.skipIf(process.platform === "win32")("preserves restrictive POSIX permissions on a verified overwrite", async () => {
    const outputPath = await tempFile("private.xlsx");
    await executeXlsx(basePlan(), { outputPath, dryRun: false, now: fixedNow });
    await chmod(outputPath, 0o600);
    const result = await executeXlsx(overwritePlan(), {
      inputPath: outputPath, outputPath, allowedSheets: ["Data"],
      overwrite: true, dryRun: false, now: fixedNow,
      preconditions: { sheetsMustExist: ["Data"] },
    });
    expect(result.receipt.status).toBe("applied");
    expect((await stat(outputPath)).mode & 0o777).toBe(0o600);
  });

  it("commits a verified overwrite only when the existing guards pass", async () => {
    const outputPath = await tempFile("existing.xlsx");
    await executeXlsx(basePlan(), { outputPath, dryRun: false, now: fixedNow });
    const original = await readFile(outputPath);
    const result = await executeXlsx(overwritePlan(), {
      inputPath: outputPath, outputPath, allowedSheets: ["Data"],
      overwrite: true, dryRun: false, now: fixedNow,
      preconditions: { sheetsMustExist: ["Data"] },
    });
    expect(result.receipt.status).toBe("applied");
    expect(result.snapshot.sheets[0]?.cells.find((cell) => cell.address === "B2")?.value).toBe(9);
    expect(await readFile(outputPath)).not.toEqual(original);
    expect(await readdir(dirname(outputPath))).toEqual(["existing.xlsx"]);
  });

  it("blocks default formula writes before creating a file", async () => {
    const outputPath = await tempFile("formula.xlsx");
    const plan: SheetPlan = {
      ...basePlan(),
      operations: [
        { id: "ensure", kind: "ensure-sheet", sheet: "Data" },
        {
          id: "formula",
          kind: "write-formulas",
          sheet: "Data",
          range: "A1",
          formulas: [["=1+1"]],
        },
      ],
    };
    const result = await executeXlsx(plan, { outputPath, dryRun: false, now: fixedNow });
    expect(result.receipt.status).toBe("blocked");
    await expect(stat(outputPath)).rejects.toThrow();
  });

  it("round-trips a scale-bank example through read-back cells", async () => {
    const outputPath = await tempFile("scale.xlsx");
    const compiled = compileScaleBank({
      module: "scale-bank",
      version: 1,
      workbook: "research-demo",
      constructs: [
        {
          code: "TRUST",
          name: "Trust",
          scale: { min: 1, max: 5 },
          items: [{ code: "TRUST1", text: "I trust this service.", source: "Demo" }],
        },
      ],
    });
    const applied = await executeXlsx(compiled.plan, { outputPath, dryRun: false, now: fixedNow });
    expect(applied.receipt.status).toBe("applied");
    const exploded = explodeSnapshot(applied.snapshot);
    expect(exploded.sheets[0]?.cells.some((cell) => cell.value === "TRUST1")).toBe(true);
    expect(exploded.sheets[0]?.frozen).toEqual({ rows: 1, columns: 0 });
  });

  it("requires an allowlist when reading an existing file", async () => {
    const outputPath = await tempFile("first.xlsx");
    const compiled = compilePlan(basePlan());
    await executeXlsx(compiled.plan, { outputPath, dryRun: false, now: fixedNow });
    const second = await executeXlsx(compiled.plan, {
      inputPath: outputPath,
      outputPath: await tempFile("second.xlsx"),
      dryRun: false,
      now: fixedNow,
    });
    expect(second.receipt.status).toBe("blocked");
    expect(second.receipt.findings[0]?.code).toBe("sheet_allowlist_required");
  });

  it("round-trips a gap-map example", async () => {
    const outputPath = await tempFile("gap.xlsx");
    const compiled = compileGapMap({
      module: "gap-map",
      version: 1,
      workbook: "research-demo",
      expected: [{ code: "A", name: "A", minimumItems: 1 }],
      observed: [{ column: "B", constructCode: "A", itemCode: "A1" }],
    });
    const applied = await executeXlsx(compiled.plan, { outputPath, dryRun: false, now: fixedNow });
    expect(applied.receipt.status).toBe("applied");
    expect(applied.snapshot.sheets[0]?.cells.some((cell) => cell.value === "covered")).toBe(true);
  });

  it("blocks merged-cell input with a failure receipt", async () => {
    const mergedPath = await tempFile("merged.xlsx");
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Data");
    sheet.getCell("A1").value = "x";
    sheet.mergeCells("A1:B1");
    await workbook.xlsx.writeFile(mergedPath);
    const result = await executeXlsx(basePlan(), {
      inputPath: mergedPath,
      outputPath: await tempFile("from-merged.xlsx"),
      dryRun: false,
      now: fixedNow,
      allowedSheets: ["Data"],
    });
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings.some((finding) => finding.code === "unsupported_workbook_feature")).toBe(
      true,
    );
    expect(result.diagnostic).toBeUndefined();
  });

  it("reports a missing input workbook as a typed read failure", async () => {
    const inputPath = await tempFile("missing.xlsx");
    const result = await executeXlsx(basePlan(), {
      inputPath,
      outputPath: await tempFile("missing-output.xlsx"),
      dryRun: false,
      now: fixedNow,
      allowedSheets: ["Data"],
    });

    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings).toEqual([
      expect.objectContaining({ code: "xlsx_input_read_failed" }),
    ]);
    expect(result.diagnostic).toMatchObject({
      type: "xlsx_input_read_failure",
      code: "xlsx_input_read_failed",
      reason: "missing",
      path: inputPath,
    });
  });

  it("reports a corrupt input workbook without calling it an unsupported feature", async () => {
    const inputPath = await tempFile("corrupt.xlsx");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(inputPath, "not an xlsx archive", "utf8");
    const result = await executeXlsx(basePlan(), {
      inputPath,
      outputPath: await tempFile("corrupt-output.xlsx"),
      dryRun: false,
      now: fixedNow,
      allowedSheets: ["Data"],
    });

    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings).toEqual([
      expect.objectContaining({ code: "xlsx_input_read_failed" }),
    ]);
    expect(result.receipt.findings.some((finding) => finding.code === "unsupported_workbook_feature")).toBe(
      false,
    );
    expect(result.diagnostic).toMatchObject({
      type: "xlsx_input_read_failure",
      code: "xlsx_input_read_failed",
      reason: "invalid_workbook",
      path: inputPath,
    });
  });

  it("blocks stale range preconditions", async () => {
    const firstPath = await tempFile("first.xlsx");
    const first = await executeXlsx(basePlan(), { outputPath: firstPath, dryRun: false, now: fixedNow });
    expect(first.receipt.status).toBe("applied");
    const result = await executeXlsx(basePlan(), {
      inputPath: firstPath,
      outputPath: await tempFile("stale.xlsx"),
      dryRun: false,
      now: fixedNow,
      allowedSheets: ["Data"],
      preconditions: {
        rangeDigests: [{ sheet: "Data", range: "A1:B2", digest: `sha256:${"0".repeat(64)}` }],
      },
    });
    expect(result.receipt.status).toBe("blocked");
    expect(result.receipt.findings[0]?.code).toBe("precondition_mismatch");
  });

  it("preserves list validation items that look like formulas", async () => {
    const outputPath = await tempFile("validation.xlsx");
    const plan: SheetPlan = {
      ...basePlan(),
      operations: [
        { id: "ensure", kind: "ensure-sheet", sheet: "Data" },
        {
          id: "write",
          kind: "write-range",
          sheet: "Data",
          range: "A1",
          values: [["x"]],
        },
        {
          id: "validate",
          kind: "set-data-validation",
          sheet: "Data",
          range: "A1",
          rule: { kind: "list", values: ["=SUM(1)", "ok"], allowBlank: true },
        },
      ],
    };
    const result = await executeXlsx(plan, { outputPath, dryRun: false, now: fixedNow });
    expect(result.receipt.status).toBe("applied");
    expect(result.snapshot.sheets[0]?.validations[0]?.rule).toMatchObject({
      kind: "list",
      values: ["=SUM(1)", "ok"],
    });
  });
});
