#!/usr/bin/env node

// Read-only baseline probe; never publish or run package lifecycle scripts.
import { parsePackRecord, parseViewRecord } from "./npm-json.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const registry = "--registry=https://registry.npmjs.org";
const candidate = JSON.parse(await readFile(join(root, "package.json"), "utf8")).version;
const directory = await mkdtemp(join(tmpdir(), "opensheet-published-alpha-"));
const example = "examples/vn-shift-kpis/intent.json";
const run = (args) => spawnSync("npm", args, { cwd: directory, encoding: "utf8", timeout: 120_000 });
function checked(args) {
  const result = run(args);
  if (result.error || result.status !== 0) {
    throw new Error(`npm ${args[0]} failed: ${result.error?.message || result.stderr || result.stdout}`);
  }
  return result.stdout;
}

try {
  const metadata = parseViewRecord(checked(["view", "opensheet-ai", "dist-tags", "versions", "--json", registry]));
  const version = metadata["dist-tags"]?.alpha;
  assert.match(version ?? "", /^\d+\.\d+\.\d+-alpha(?:\.[0-9A-Za-z-]+)*$/);
  const published = Array.isArray(metadata.versions) ? metadata.versions : [metadata.versions];
  assert.ok(published.includes(version), "alpha tag does not resolve to a published version");
  assert.ok(!published.includes(candidate), `Candidate version ${candidate} is already published; choose an unused version`);
  const packed = parsePackRecord(checked(["pack", `opensheet-ai@${version}`, "--ignore-scripts", "--json", registry]));
  assert.equal(packed.name, "opensheet-ai");
  assert.equal(packed.version, version);
  assert.equal(basename(packed.filename), packed.filename);
  const files = packed.files.map((file) => file.path).sort();
  await writeFile(join(directory, "package.json"), JSON.stringify({ private: true, type: "module" }));
  checked(["install", join(directory, packed.filename), "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund", "--no-package-lock", registry]);
  const packageRoot = join(directory, "node_modules", "opensheet-ai");
  assert.equal(JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8")).version, version);

  const installed = (...args) => run(["exec", "--offline", "--yes=false", "--", "opensheet-ai", ...args]);
  const shipped = files.includes(example);
  const shippedIntent = join(packageRoot, example);
  if (shipped) await access(shippedIntent);
  const preview = installed("preview", shippedIntent, "--format", "text");
  // Control: use the same typed fixture outside node_modules to distinguish missing
  // packaged data from a broken installed CLI/compiler.
  const control = join(directory, "control-intent.json");
  await writeFile(control, await readFile(join(root, example)));
  const controlCompile = installed("compile", control);
  let controlCompiled = false;
  if (controlCompile.status === 0) {
    controlCompiled = JSON.parse(controlCompile.stdout).schemaVersion === "opensheet.plan.v1";
  }
  const report = {
    candidate, distTags: metadata["dist-tags"], publishedVersion: version,
    archive: packed.filename, integrity: packed.integrity, files,
    installedVersion: version, shippedVietnameseIntent: shipped,
    installedPreviewExit: preview.status,
    installedPreview: preview.stdout.trim() || preview.stderr.trim(),
    controlCompileExit: controlCompile.status,
    controlCompiled,
    diagnosis: !controlCompiled ? "installed-compiler-failed" : !shipped ? "missing-packaged-example" :
      preview.status === 0 ? "installed-preview-works" : "installed-preview-failed",
  };
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  assert.ok(controlCompiled, "Published alpha could not compile the Vietnamese control fixture");
  if (shipped && preview.status !== 0) {
    throw new Error("Published alpha ships the example but its preview command failed");
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}
