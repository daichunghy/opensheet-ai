import { describe, expect, it } from "vitest";
// @ts-expect-error JavaScript release helper has no emitted declaration.
import { parsePackRecord, parseViewRecord } from "../scripts/npm-json.mjs";
import { parsePackFilePaths } from "../scripts/check-release-candidate.mjs";

const record = {
  name: "opensheet-ai", version: "0.1.0-alpha.6", filename: "opensheet-ai-0.1.0-alpha.6.tgz",
  files: [{ path: "package.json" }, { path: "dist/index.js" }],
};

describe("npm pack single-candidate JSON", () => {
  it.each([
    [record],
    { [record.name]: record },
    record,
  ].map(payload => ({ payload })))("accepts a single legacy or current manifest: %j", ({ payload }) => {
    expect(parsePackRecord(JSON.stringify(payload))).toEqual(record);
    expect(parsePackFilePaths(JSON.stringify(payload))).toEqual(["dist/index.js", "package.json"]);
  });
  it("allows preceding lifecycle notices", () => {
    expect(parsePackRecord("notice [local-only]\n" + JSON.stringify({ [record.name]: record }))).toEqual(record);
  });
  it("rejects a truncated outer manifest rather than accepting its nested record", () => {
    expect(() => parsePackRecord("{\n  " + JSON.stringify(record))).toThrow(/npm pack JSON/);
  });
  it.each([
    [],
    [record, record],
    { [record.name]: record, other: { ...record, name: "other" } },
    { wrong: record },
    null,
    { unexpected: 123 },
  ].map(payload => ({ payload })))("rejects an ambiguous or invalid manifest: %j", ({ payload }) => {
    expect(() => parsePackRecord(JSON.stringify(payload))).toThrow(/npm pack JSON/);
  });
});

describe("npm view single-package metadata", () => {
  const metadata = { "dist-tags": { alpha: "0.1.0-alpha.5" }, versions: ["0.1.0-alpha.5"] };
  it("accepts the npm 11 projection and npm 12 single-record array", () => {
    for (const payload of [metadata, [metadata]]) {
      expect(parseViewRecord(JSON.stringify(payload))).toEqual(metadata);
    }
  });
  it("rejects ambiguous metadata", () => {
    for (const payload of [[metadata, metadata], [], {}, null]) {
      expect(() => parseViewRecord(JSON.stringify(payload))).toThrow(/npm view JSON/);
    }
  });
});
