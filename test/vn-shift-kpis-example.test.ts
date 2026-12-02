import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import ExcelJS from "exceljs";
import { afterEach, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const example = join(root, "examples/vn-shift-kpis/intent.json");
const cli = join(root, "dist/cli.js");
const workspaces: string[] = [];

async function workspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "opensheet-vn-kpis-"));
  workspaces.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("Vietnamese shift KPI worksheet example", () => {
  it("preserves Vietnamese labels and numeric cells in the generated XLSX", async () => {
    const dir = await workspace();
    const plan = join(dir, "plan.json");
    const output = join(dir, "kpi-ca-ban-hang.xlsx");

    const { stdout: compiled } = await exec(process.execPath, [cli, "compile", example]);
    await writeFile(plan, compiled, "utf8");
    await exec(process.execPath, [cli, "validate", plan]);

    const { stdout: preview } = await exec(process.execPath, [cli, "apply-xlsx", plan, "--out", output]);
    expect(JSON.parse(preview).status).toBe("dry-run");
    await expect(stat(output)).rejects.toMatchObject({ code: "ENOENT" });

    const { stdout: applied } = await exec(process.execPath, [cli, "apply-xlsx", plan, "--out", output, "--apply"]);
    expect(JSON.parse(applied).status).toBe("applied");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(output);
    const sheet = workbook.getWorksheet("KPI ca bán hàng");
    expect(sheet).toBeDefined();
    expect(sheet?.getCell("B2").value).toBe("Doanh thu trong ngày");
    expect(sheet?.getCell("C2").value).toBe(48200000);
    expect(sheet?.getCell("G2").value).toBe("đ/ngày");
    expect(sheet?.getCell("B4").value).toBe("Tỷ lệ giao đúng hẹn");
    expect(sheet?.getCell("C4").value).toBe(0.89);
    expect([2, 3, 4].map((row) => sheet?.getCell(`F${row}`).value)).toEqual(["watch", "met", "below"]);
    expect(sheet?.getCell("E2").value).toBe(-1800000);
  });

  it("rejects a localized display string in a numeric input field", async () => {
    const dir = await workspace();
    const localized = join(dir, "bad-intent.json");
    const intent = JSON.parse(await readFile(example, "utf8"));
    intent.kpis[0].actual = "48.200.000";
    await writeFile(localized, JSON.stringify(intent), "utf8");

    await expect(exec(process.execPath, [cli, "compile", localized])).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("actual must be a finite number"),
    });
  });
});
