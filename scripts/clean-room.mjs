#!/usr/bin/env node

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, copyFile, mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const requiredFiles = [
  "package.json",
  "LICENSE",
  "README.md",
  "dist/index.js",
  "dist/index.d.ts",
  "dist/cli.js",
  "dist/adapters/memory.js",
  "dist/adapters/memory.d.ts",
  "dist/adapters/xlsx.js",
  "dist/adapters/xlsx.d.ts",
  "schemas/plan.v1.schema.json",
  "schemas/receipt.v1.schema.json",
  "schemas/capability.v1.schema.json",
  "schemas/snapshot.v1.schema.json",
  "schemas/intent.scale-bank.v1.schema.json",
  "schemas/intent.gap-map.v1.schema.json",
  "schemas/intent.kpi-threshold.v1.schema.json",
  "examples/scale-bank.json",
  "examples/gap-map.json",
  "examples/vn-shift-kpis/guide.md",
  "examples/vn-shift-kpis/intent.json",
  "examples/vn-shift-kpis/expected.json",
];

const importProbe = `
  const fs = await import("node:fs");
  const modules = {
    root: await import("opensheet-ai"),
    memory: await import("opensheet-ai/memory"),
    xlsx: await import("opensheet-ai/xlsx"),
  };
  const requiredExports = {
    root: ["compilePlan", "compileScaleBank", "assertSheetPlan"],
    memory: ["createEmptyWorkbook", "executeInMemory", "memoryAdapter", "MEMORY_CAPABILITY"],
    xlsx: ["executeXlsx", "xlsxAdapter", "XLSX_CAPABILITY"],
  };
  for (const [moduleName, names] of Object.entries(requiredExports)) {
    for (const name of names) {
      if (!(name in modules[moduleName])) {
        throw new Error("Missing public export " + moduleName + "." + name);
      }
    }
  }
  const compiled = modules.root.compileScaleBank({
    module: "scale-bank",
    version: 1,
    workbook: "clean-room-import",
    constructs: [{
      code: "T",
      name: "T",
      scale: { min: 1, max: 5 },
      items: [{ code: "T1", text: "Clean room import item" }],
    }],
  });
  const memoryResult = modules.memory.executeInMemory(
    compiled.plan,
    modules.memory.createEmptyWorkbook("clean-room-import"),
    { now: () => "2026-08-24T00:00:00.000Z" },
  );
  if (memoryResult.receipt.status !== "dry-run") {
    throw new Error("Unexpected memory smoke status: " + memoryResult.receipt.status);
  }
  if (modules.memory.MEMORY_CAPABILITY.adapterId !== "opensheet-ai/memory") {
    throw new Error("Memory capability identity is not package-stable");
  }
  if (modules.xlsx.XLSX_CAPABILITY.adapterId !== "opensheet-ai/xlsx") {
    throw new Error("XLSX capability identity is not package-stable");
  }
  const xlsxPath = process.cwd() + "/clean-room-smoke.xlsx";
  const xlsxResult = await modules.xlsx.executeXlsx(compiled.plan, {
    outputPath: xlsxPath,
    dryRun: false,
    now: () => "2026-08-24T00:00:00.000Z",
  });
  if (xlsxResult.receipt.status !== "applied" || !fs.existsSync(xlsxPath)) {
    throw new Error("XLSX public export did not write an applied clean-room workbook");
  }
`;

let directory;
let tarballPath;
let failure;

try {
  const pack = spawnSync("npm", ["pack", "--silent"], { cwd: root, encoding: "utf8" });
  if (pack.status !== 0) {
    throw new Error(pack.stderr || pack.stdout || "npm pack failed");
  }

  const tarballName = pack.stdout.trim().split(/\r?\n/).at(-1);
  if (!tarballName?.endsWith(".tgz")) {
    throw new Error(`unexpected pack output: ${pack.stdout}`);
  }
  tarballPath = join(root, tarballName);

  directory = await mkdtemp(join(tmpdir(), "opensheet-clean-"));
  const consumerRoot = join(directory, "consumer");
  await mkdir(consumerRoot);
  await writeFile(
    join(consumerRoot, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );

  const install = spawnSync(
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--no-package-lock",
      "--omit=dev",
      "--prefix",
      consumerRoot,
      tarballPath,
    ],
    { cwd: directory, encoding: "utf8" },
  );
  if (install.status !== 0) {
    throw new Error(`${install.stderr || ""}${install.stdout || ""}package install failed`);
  }

  const packageRoot = join(consumerRoot, "node_modules", "opensheet-ai");
  const listing = await readdir(packageRoot);
  if (!listing.includes("dist") || listing.includes("src") || listing.includes("docs")) {
    throw new Error(`clean-room install contents unexpected: ${listing.join(", ")}`);
  }

  const packageJson = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8"));
  const sourcePackage = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.equal(packageJson.version, sourcePackage.version);
  const missing = [];
  for (const path of requiredFiles) {
    try {
      await access(join(packageRoot, path));
    } catch {
      missing.push(path);
    }
  }
  for (const [subpath, target] of Object.entries(packageJson.exports ?? {})) {
    for (const condition of ["default", "types"]) {
      const exportTarget = target?.[condition];
      if (typeof exportTarget !== "string") {
        throw new Error(`Export ${subpath} is missing ${condition} target`);
      }
      try {
        await access(join(packageRoot, exportTarget));
      } catch {
        missing.push(exportTarget.replace(/^\.\//, ""));
      }
    }
  }
  if (missing.length > 0) {
    throw new Error(`clean-room install missing required files:\n${missing.join("\n")}`);
  }

  const importResult = spawnSync(process.execPath, ["--input-type=module", "-e", importProbe], {
    cwd: consumerRoot,
    encoding: "utf8",
  });
  if (importResult.status !== 0) {
    throw new Error(
      `${importResult.stderr || ""}${importResult.stdout || ""}clean-room public export import failed (status ${String(importResult.status)})`,
    );
  }

  const intent = {
    module: "scale-bank",
    version: 1,
    workbook: "clean-room",
    constructs: [
      {
        code: "T",
        name: "T",
        scale: { min: 1, max: 5 },
        items: [{ code: "T1", text: "Clean room item" }],
      },
    ],
  };
  const intentPath = join(directory, "intent.json");
  await writeFile(intentPath, JSON.stringify(intent));
  const cliResult = spawnSync(process.execPath, [join(packageRoot, "dist/cli.js"), "compile", intentPath], {
    cwd: consumerRoot,
    encoding: "utf8",
  });
  if (cliResult.status !== 0 || !cliResult.stdout.includes("opensheet.plan.v1")) {
    throw new Error(
      `${cliResult.stderr || ""}${cliResult.stdout || ""}clean-room CLI compile failed (status ${String(cliResult.status)})`,
    );
  }

  // Exercise the same npm-installed executable and inputs as the packaged guide.
  const vnExample = join(packageRoot, "examples/vn-shift-kpis");
  const vnIntent = join(consumerRoot, "kpi-intent.json");
  const originalIntent = await readFile(join(vnExample, "intent.json"));
  await writeFile(vnIntent, originalIntent);
  const vnPlan = join(consumerRoot, "kpi-plan.json");
  const vnOutput = join(consumerRoot, "kpi-ca-ban-hang.xlsx");
  const installedCli = (args, expectedExit = 0) => {
    const result = spawnSync("npm", ["exec", "--offline", "--yes=false", "--", "opensheet-ai", ...args], {
      cwd: consumerRoot,
      encoding: "utf8",
    });
    if (result.error || result.status !== expectedExit) {
      throw new Error(`Vietnamese quickstart CLI ${args[0]} exited ${result.status}, expected ${expectedExit}: ${result.stderr || result.stdout || result.error?.message}`);
    }
    return result.stdout;
  };

  const previewText = installedCli(["preview", vnIntent, "--format", "text"]);
  assert.match(previewText, /Receipt status: dry-run/);
  assert.match(previewText, /Workbook state: unchanged/);
  assert.match(previewText, /KPI ca bán hàng/);
  await assert.rejects(stat(vnOutput), { code: "ENOENT" });

  await writeFile(vnPlan, installedCli(["compile", vnIntent]));
  installedCli(["validate", vnPlan]);
  const vnApply = ["apply-xlsx", vnPlan, "--out", vnOutput];
  const vnPreview = JSON.parse(installedCli(vnApply));
  assert.equal(vnPreview.status, "dry-run");
  assert.equal(vnPreview.beforeDigest, vnPreview.afterDigest);
  await assert.rejects(stat(vnOutput), { code: "ENOENT" });

  const vnApplied = JSON.parse(installedCli([...vnApply, "--apply"]));
  assert.equal(vnApplied.status, "applied");
  assert.equal(vnApplied.afterDigest, vnPreview.projectedAfterDigest);

  // A second apply must not replace the original file, even when passed as input.
  const originalWorkbook = await readFile(vnOutput);
  const existingArgs = ["apply-xlsx", vnPlan, "--in", vnOutput, "--allow-sheet", "KPI ca bán hàng"];
  const refused = JSON.parse(installedCli([...existingArgs, "--out", vnOutput, "--apply"], 1));
  assert.equal(refused.status, "blocked");
  assert.ok(refused.findings.some((finding) => finding.code === "overwrite_refused"));
  assert.deepEqual(await readFile(vnOutput), originalWorkbook);

  // Exporting to a distinct destination must preserve the original XLSX bytes.
  const vnCopy = join(consumerRoot, "kpi-ca-ban-hang-copy.xlsx");
  const copyArgs = [...existingArgs, "--out", vnCopy];
  const copyPreview = JSON.parse(installedCli(copyArgs));
  assert.equal(copyPreview.status, "dry-run");
  assert.equal(copyPreview.beforeDigest, copyPreview.afterDigest);
  await assert.rejects(stat(vnCopy), { code: "ENOENT" });
  assert.deepEqual(await readFile(vnOutput), originalWorkbook);
  const copyApplied = JSON.parse(installedCli([...copyArgs, "--apply"]));
  assert.equal(copyApplied.status, "applied");
  assert.equal(copyApplied.afterDigest, copyPreview.projectedAfterDigest);
  assert.deepEqual(await readFile(vnOutput), originalWorkbook);
  assert.deepEqual(await readFile(vnIntent), originalIntent);
  assert.deepEqual(await readFile(join(vnExample, "intent.json")), originalIntent);

  const readback = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { readFile } from "node:fs/promises";
    import { createRequire } from "node:module";
    const ExcelJS = createRequire(process.argv[1])("exceljs");
    const expected = JSON.parse(await readFile(process.argv[2], "utf8"));
    assert.equal(expected.sheet, "KPI ca bán hàng");
    assert.equal(expected.range, "A1:G4");
    for (const path of process.argv.slice(3)) {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(path);
      const sheet = workbook.getWorksheet(expected.sheet);
      assert.ok(sheet, "Vietnamese worksheet name not preserved");
      assert.deepEqual(
        Array.from({ length: 4 }, (_, row) =>
          Array.from({ length: 7 }, (_, column) => sheet.getCell(row + 1, column + 1).value)),
        expected.rows,
      );
    }
  `, join(packageRoot, "package.json"), join(vnExample, "expected.json"), vnOutput, vnCopy], { cwd: consumerRoot, encoding: "utf8" });
  if (readback.status !== 0) {
    throw new Error(`Vietnamese quickstart XLSX readback failed: ${readback.stderr || readback.stdout || readback.error?.message}`);
  }
  const tarballDigest = sha256(await readFile(tarballPath));
  process.stdout.write(`clean-room tested tarball: ${tarballName} sha256=${tarballDigest}\n`);
  // Retain only synthetic, validated outputs when a fresh evidence directory is explicitly requested.
  if (process.env.OPENSHEET_CANDIDATE_DIR) {
    const evidence = resolve(process.env.OPENSHEET_CANDIDATE_DIR);
    await mkdir(evidence); // Do not overwrite a previous evidence bundle.
    for (const path of [tarballPath, vnIntent, vnPlan, vnOutput, vnCopy, join(vnExample, "expected.json")]) {
      await copyFile(path, join(evidence, basename(path)));
    }
    await writeFile(join(evidence, "preview.txt"), previewText);
    await writeFile(join(evidence, "receipts.json"), JSON.stringify({ preview: vnPreview, applied: vnApplied, refused, copyPreview, copyApplied }, null, 2) + "\n");
    await writeFile(join(evidence, "verification.json"), JSON.stringify({
      version: packageJson.version,
      node: process.version,
      commit: process.env.GITHUB_SHA ?? null,
      tarball: tarballName,
      tarballSha256: tarballDigest,
      workbookSha256: sha256(originalWorkbook),
      checks: ["installed-cli", "preview-no-write", "readback-A1:G4", "overwrite-refused", "source-bytes-unchanged", "distinct-output"],
    }, null, 2) + "\n");
  }
  process.stdout.write("clean-room Vietnamese KPI quickstart: pass\n");

  process.stdout.write("clean-room pack/install/import: pass\n");
} catch (error) {
  failure = error instanceof Error ? error.message : String(error);
} finally {
  if (tarballPath) {
    await rm(tarballPath, { force: true });
  }
  if (directory) {
    await rm(directory, { recursive: true, force: true });
  }
}

if (failure) {
  process.stderr.write(`${failure}\n`);
  process.exitCode = 1;
}
