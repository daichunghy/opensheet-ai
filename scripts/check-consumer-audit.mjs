#!/usr/bin/env node

// Release gate: audit an ordinary installation of the exact local package.
// No publication, lifecycle scripts, or consumer overrides.
import { parsePackRecord } from "./npm-json.mjs";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("..", import.meta.url));
const registry = "--registry=https://registry.npmjs.org";
const runNpm = (args, cwd) =>
  spawnSync("npm", args, { cwd, encoding: "utf8", timeout: 120_000 });

export async function checkConsumerAudit({ root = repository, run = runNpm } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "opensheet-consumer-audit-"));
  const checked = (args, cwd) => {
    const result = run(args, cwd);
    if (result.error || result.status !== 0) {
      throw new Error(`npm ${args[0]} failed: ${result.error?.message || result.stderr || result.stdout || "no output"}`);
    }
    return result.stdout;
  };
  try {
    const source = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    const packed = parsePackRecord(checked(
      ["pack", "--ignore-scripts", "--json", "--pack-destination", directory], root,
    ));
    if (packed?.name !== source.name || packed?.version !== source.version ||
        typeof packed?.filename !== "string" || basename(packed.filename) !== packed.filename ||
        !packed.filename.endsWith(".tgz")) {
      throw new Error("Unexpected npm pack identity");
    }
    await writeFile(join(directory, "package.json"), JSON.stringify({
      name: "opensheet-consumer-audit", version: "1.0.0", private: true,
    }));
    checked(["install", join(directory, packed.filename), "--save-exact",
      "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund", "--package-lock", registry], directory);
    const installed = JSON.parse(await readFile(join(directory, "node_modules", source.name, "package.json"), "utf8"));
    if (installed.name !== source.name || installed.version !== source.version) {
      throw new Error("Installed candidate does not match the packed package");
    }
    // Do not mistake an invalid bundled dependency tree for a clean audit.
    checked(["ls", "--omit=dev", "--all", "--json"], directory);
    const audit = run(["audit", "--omit=dev", "--audit-level=high", "--json", registry], directory);
    if (audit.error) throw new Error(`npm audit failed: ${audit.error.message}`);
    let counts;
    try {
      counts = JSON.parse(audit.stdout).metadata.vulnerabilities;
    } catch {
      throw new Error(`npm audit did not return a vulnerability report: ${audit.stderr || audit.stdout}`);
    }
    if (!["high", "critical", "total"].every((key) => Number.isInteger(counts?.[key]) && counts[key] >= 0)) {
      throw new Error("npm audit returned invalid vulnerability counts");
    }
    const report = { package: source.name, version: source.version, scope: "fresh-consumer", vulnerabilities: counts };
    if (audit.status !== 0 || counts.high > 0 || counts.critical > 0) {
      throw new Error(`Fresh consumer audit failed: ${JSON.stringify(report)} (npm exit ${audit.status})`);
    }
    return report;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.stdout.write(JSON.stringify(await checkConsumerAudit(), null, 2) + "\n");
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
