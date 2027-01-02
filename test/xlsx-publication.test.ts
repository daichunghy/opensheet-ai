import { link, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { executeXlsx } from "../src/adapters/xlsx.js";
import { basePlan } from "./helpers.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, link: vi.fn(actual.link) };
});

describe("XLSX publication on a filesystem without usable hard links", () => {
  it.each(["ENOTSUP", "EPERM"])("fails closed after verification when link returns %s", async (code) => {
    const directory = await mkdtemp(join(tmpdir(), "opensheet-publication-"));
    const inputPath = join(directory, "Nguồn.xlsx");
    const outputPath = join(directory, "Kết quả.xlsx");
    try {
      const now = () => "2026-08-23T00:00:00.000Z";
      const original = await executeXlsx(basePlan(), { outputPath: inputPath, dryRun: false, now });
      expect(original.receipt.status).toBe("applied");
      const bytes = await readFile(inputPath);

      vi.mocked(link).mockRejectedValueOnce(Object.assign(new Error("synthetic link failure"), { code }));
      const result = await executeXlsx(basePlan(), {
        inputPath, outputPath, allowedSheets: ["Data"], dryRun: false, now,
      });
      expect(result.receipt.status).toBe("blocked");
      expect(result.receipt.beforeDigest).toBe(result.receipt.afterDigest);
      expect(await readFile(inputPath)).toEqual(bytes);
      await expect(stat(outputPath)).rejects.toMatchObject({ code: "ENOENT" });
      expect(await readdir(directory)).toEqual(["Nguồn.xlsx"]);
      expect(result.receipt.findings[0]).toMatchObject({
        code: "xlsx_write_failed",
        message: expect.stringContaining("hard-link-capable local volume"),
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
