// npm 11 emits an array; npm 12 emits an object keyed by package name.
// Keep release checks on a single local or registry package, never an
// arbitrary first entry from a workspace/multi-package response.
export function parsePackRecord(output) {
  const source = String(output ?? "").trim();
  const start = source.match(/(?:^|\n)[ \t]*(?=[\[{])/);
  let payload;
  // prepack lifecycle notices can precede JSON on stdout. Parse the entire
  // suffix, never salvage one entry from a malformed or truncated manifest.
  try {
    if (!start) throw new Error("missing JSON");
    payload = JSON.parse(source.slice(start.index + start[0].length));
  } catch {
    throw new Error("npm pack JSON must identify exactly one package");
  }
  const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const record = (value) => object(value) &&
    (Array.isArray(value.files) || typeof value.filename === "string");

  if (Array.isArray(payload) && payload.length === 1 && record(payload[0])) {
    return payload[0];
  }
  if (record(payload)) return payload;
  if (object(payload)) {
    const entries = Object.entries(payload);
    if (entries.length === 1) {
      const [[name, candidate]] = entries;
      if (record(candidate) && candidate.name === name) return candidate;
    }
  }
  throw new Error("npm pack JSON must identify exactly one package");
}

// npm 11 reports a single npm view projection as an object, while npm 12
// wraps that projection in an array. Reject a multi-package projection.
export function parseViewRecord(output) {
  const payload = JSON.parse(output);
  const record = Array.isArray(payload) && payload.length === 1 ? payload[0] : payload;
  if (!record || typeof record !== "object" || Array.isArray(record) ||
      !record["dist-tags"] || typeof record["dist-tags"] !== "object" ||
      Array.isArray(record["dist-tags"]) || !Object.hasOwn(record, "versions")) {
    throw new Error("npm view JSON must identify exactly one package");
  }
  return record;
}
