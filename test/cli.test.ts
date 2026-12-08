import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";

function capture() {
  let text = "";
  const stdout = new Writable({
    write(chunk, _encoding, callback) {
      text += String(chunk);
      callback();
    },
  });
  const stderr = new Writable({
    write(chunk, _encoding, callback) {
      text += String(chunk);
      callback();
    },
  });
  return {
    stdout,
    stderr,
    output: () => text,
  };
}

describe("CLI", () => {
  it("compiles, validates, and dry-runs the scale-bank example as a receipt", async () => {
    const compiled = capture();
    expect(await runCli(["compile", "examples/scale-bank.json"], compiled)).toBe(0);
    const plan = JSON.parse(compiled.output()) as { schemaVersion: string; target: { workbook: string } };
    expect(plan.schemaVersion).toBe("opensheet.plan.v1");

    const directory = await mkdtemp(join(tmpdir(), "opensheet-cli-"));
    const planPath = join(directory, "plan.json");
    await writeFile(planPath, compiled.output());

    const validated = capture();
    expect(await runCli(["validate", planPath], validated)).toBe(0);
    expect(JSON.parse(validated.output()).digest).toMatch(/^sha256:/);

    const preview = capture();
    expect(await runCli(["apply-memory", planPath], preview)).toBe(0);
    const receipt = JSON.parse(preview.output()) as { status: string; schemaVersion: string };
    expect(receipt.status).toBe("dry-run");
    expect(receipt.schemaVersion).toBe("opensheet.receipt.v1");
    expect(preview.output()).not.toContain("I trust this service.");
  });

  it.each([
    { workbookId: "ca-sang", options: [], status: "blocked", exitCode: 1 },
    { workbookId: "ca-sang", options: ["--apply", "--print-workbook"], status: "blocked", exitCode: 1 },
    { workbookId: "vn-retail-shift-demo", options: ["--apply", "--print-workbook"], status: "applied", exitCode: 0 },
  ])("reports $status for apply-memory on workbook $workbookId with $options", async ({
    workbookId, options, status, exitCode,
  }) => {
    const directory = await mkdtemp(join(tmpdir(), "opensheet-cli-memory-"));
    try {
      const planPath = join(directory, "plan.json");
      const workbookPath = join(directory, "workbook.json");
      const workbook = { id: workbookId, sheets: {} };
      const source = JSON.stringify(workbook);
      const compiled = capture();
      expect(await runCli(["compile", "examples/vn-shift-kpis/intent.json"], compiled)).toBe(0);
      await writeFile(planPath, compiled.output());
      await writeFile(workbookPath, source);

      const result = capture();
      const code = await runCli(["apply-memory", planPath, workbookPath, ...options], result);
      const output = JSON.parse(result.output());
      const receipt = options.includes("--print-workbook") ? output.receipt : output;
      expect(receipt.status).toBe(status);
      expect(await readFile(workbookPath, "utf8")).toBe(source);
      if (status === "blocked") {
        expect(receipt.findings).toEqual([
          expect.objectContaining({ code: "workbook_identity_mismatch" }),
        ]);
        expect(receipt.afterDigest).toBe(receipt.beforeDigest);
        if (options.includes("--print-workbook")) expect(output.workbook).toEqual(workbook);
      } else {
        expect(output.workbook.sheets["KPI ca bán hàng"].cells.B2).toEqual({
          kind: "value",
          value: "Doanh thu trong ngày",
        });
      }
      expect(code).toBe(exitCode);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("compiles the gap-map example", async () => {
    const compiled = capture();
    expect(await runCli(["compile", "examples/gap-map.json"], compiled)).toBe(0);
    expect(JSON.parse(compiled.output()).source.module).toBe("gap-map");
  });

  it("rejects malformed workbook JSON instead of executing", async () => {
    const compiled = capture();
    await runCli(["compile", "examples/scale-bank.json"], compiled);
    const directory = await mkdtemp(join(tmpdir(), "opensheet-cli-"));
    const planPath = join(directory, "plan.json");
    const workbookPath = join(directory, "workbook.json");
    await writeFile(planPath, compiled.output());
    await writeFile(workbookPath, JSON.stringify({ id: 1 }));
    const preview = capture();
    await expect(runCli(["apply-memory", planPath, workbookPath], preview)).rejects.toThrow(/id must be/);
  });
});
