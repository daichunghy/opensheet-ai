import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
// @ts-expect-error JavaScript release script has no emitted declaration.
import { checkConsumerAudit } from "../scripts/check-consumer-audit.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
function fixture(audit: { status: number | null; stdout: string; stderr?: string }, failInstall = false, invalidTree = false, packPayload?: unknown) {
  const calls: string[][] = [];
  let directory = "";
  const run = (args: string[], cwd: string) => {
    calls.push(args);
    if (args[0] === "pack") {
      directory = args[args.indexOf("--pack-destination") + 1]!;
      expect(cwd).toBe(root);
      expect(args).toContain("--ignore-scripts");
      return { status: 0, stdout: JSON.stringify(packPayload ?? [{ name: pkg.name, version: pkg.version, filename: "candidate.tgz" }]) };
    }
    expect(cwd).toBe(directory);
    if (args[0] === "install") {
      expect(args).toContain(join(directory, "candidate.tgz"));
      expect(args).toContain("--ignore-scripts");
      expect(args).toContain("--package-lock");
      expect(JSON.parse(readFileSync(join(directory, "package.json"), "utf8"))).not.toHaveProperty("overrides");
      if (failInstall) return { status: 1, stderr: "install failed" };
      const path = join(directory, "node_modules", pkg.name);
      mkdirSync(path, { recursive: true });
      writeFileSync(join(path, "package.json"), JSON.stringify({ name: pkg.name, version: pkg.version }));
      return { status: 0, stdout: "" };
    }
    if (args[0] === "ls") {
      expect(args).toContain("--all");
      expect(args).toContain("--omit=dev");
      return invalidTree ? { status: 1, stderr: "invalid dependency tree" } : { status: 0, stdout: "{}" };
    }
    expect(args).toContain("--audit-level=high");
    expect(args).toContain("--omit=dev");
    return audit;
  };
  return { run, calls, directory: () => directory };
}
const report = (high: number, critical = 0) =>
  JSON.stringify({ metadata: { vulnerabilities: { high, critical, total: high + critical } } });
describe("fresh consumer audit gate", () => {
  it("packs, installs without root overrides, audits and cleans up", async () => {
    const f = fixture({ status: 0, stdout: report(0) });
    expect(await checkConsumerAudit({ root, run: f.run })).toMatchObject({ scope: "fresh-consumer", version: pkg.version });
    expect(f.calls.map((x) => x[0])).toEqual(["pack", "install", "ls", "audit"]);
    expect(existsSync(f.directory())).toBe(false);
  });
  it("accepts the npm 12 name-keyed manifest and audits the exact package", async () => {
    const f = fixture({ status: 0, stdout: report(0) }, false, false, {
      [pkg.name]: { name: pkg.name, version: pkg.version, filename: "candidate.tgz" },
    });
    expect(await checkConsumerAudit({ root, run: f.run })).toMatchObject({ version: pkg.version });
    expect(f.calls.map((x) => x[0])).toEqual(["pack", "install", "ls", "audit"]);
    expect(existsSync(f.directory())).toBe(false);
  });
  it("rejects extra pack records before installing anything", async () => {
    const candidate = { name: pkg.name, version: pkg.version, filename: "candidate.tgz" };
    const f = fixture({ status: 0, stdout: report(0) }, false, false, [candidate, candidate]);
    await expect(checkConsumerAudit({ root, run: f.run })).rejects.toThrow(/npm pack JSON/);
    expect(f.calls.map((x) => x[0])).toEqual(["pack"]);
    expect(existsSync(f.directory())).toBe(false);
  });
  it.each([
    { status: 1, stdout: report(3) },
    { status: 0, stdout: report(1) },
    { status: 0, stdout: report(0, 1) },
    { status: null, stdout: report(0) },
    { status: 0, stdout: "{}" },
  ])("fails closed and cleans up on audit failure: %j", async (audit) => {
    const f = fixture(audit);
    await expect(checkConsumerAudit({ root, run: f.run })).rejects.toThrow(/audit/);
    expect(existsSync(f.directory())).toBe(false);
  });
  it("rejects an invalid installed dependency tree before audit", async () => {
    const f = fixture({ status: 0, stdout: report(0) }, false, true);
    await expect(checkConsumerAudit({ root, run: f.run })).rejects.toThrow("npm ls failed");
    expect(f.calls.map((x) => x[0])).toEqual(["pack", "install", "ls"]);
    expect(existsSync(f.directory())).toBe(false);
  });
  it("never audits a failed installation", async () => {
    const f = fixture({ status: 0, stdout: report(0) }, true);
    await expect(checkConsumerAudit({ root, run: f.run })).rejects.toThrow("npm install failed");
    expect(f.calls.map((x) => x[0])).toEqual(["pack", "install"]);
    expect(existsSync(f.directory())).toBe(false);
  });
});
