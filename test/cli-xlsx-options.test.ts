import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";

function capture() {
  let text = "";
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      text += String(chunk);
      callback();
    },
  });
  return { stdout: stream, stderr: stream, output: () => text };
}

describe("XLSX CLI option values", () => {
  it("does not advertise CLI overwrite as a supported replacement operation", async () => {
    const io = capture();
    expect(await runCli(["--help"], io)).toBe(0);
    const usage = io.output().split("\n").find((line) => line.includes("apply-xlsx <plan.json>"));
    expect(usage).not.toContain("[--overwrite]");
    expect(io.output()).toContain("Existing-file replacement requires the library API");
  });

  it.each([
    { before: [], after: ["--out", "--overwrite"], message: "--out requires <file.xlsx>." },
    { before: ["--out"], after: ["--in", "--overwrite"], message: "--in requires <file.xlsx>." },
    { before: ["--out"], after: ["--allow-sheet", "--overwrite"], message: "--allow-sheet requires a worksheet name." },
    { before: ["--out"], after: ["--allow-sheet", "KPI ca bán hàng", "--allow-sheet"], message: "--allow-sheet requires a worksheet name." },
  ])("rejects a missing value: $after", async ({ before, after, message }) => {
    const directory = await mkdtemp(join(tmpdir(), "opensheet-cli-xlsx-options-"));
    try {
      const planPath = join(directory, "plan.json");
      const outputPath = join(directory, "Kết quả.xlsx");
      const compiled = capture();
      expect(await runCli(["compile", "examples/vn-shift-kpis/intent.json"], compiled)).toBe(0);
      await writeFile(planPath, compiled.output());

      const io = capture();
      const outputArg = before.length ? [...before, outputPath] : [];
      await expect(runCli(["apply-xlsx", planPath, ...outputArg, ...after], io)).rejects.toThrow(message);
      expect(io.output()).toBe("");
      expect(await readdir(directory)).toEqual(["plan.json"]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
