# OpenSheet-AI compatibility

**Status:** public alpha prerelease (not stable)
**Package version:** `0.1.0-alpha.5`
**Public semver:** unstable alpha. Breaking changes may still occur between alpha releases; do not treat exports as production-stable.

## Consumer dependency audit note (#47)

npm only applies overrides from the root consumer project; the library's
repository overrides and lockfile do **not** propagate into an installed
package. A green repository audit is therefore not a green consumer audit.
[Issue #47](https://github.com/daichunghy/opensheet-ai/issues/47) remains open.

### Reproduce in an isolated npm project

On Node.js 20 or 22, create a new directory (not a production project). For
the currently published alpha, use the exact version:

```sh
npm init -y
npm install --save-exact --ignore-scripts opensheet-ai@0.1.0-alpha.5
npm ls exceljs unzipper uuid --all
npm audit --omit=dev --audit-level=high
```

A nonzero audit exit is a failed check, not a reason to lower the threshold.
For a future release candidate, replace the version in the install command
with the absolute path to a locally generated `.tgz` from `npm pack`; first
run the repository's build and verification gates. Do not publish to test.

### Temporary consumer mitigation

Where the application's dependency policy permits it, merge these scoped
overrides into the **consumer** project's existing root `package.json`:

```json
{
  "overrides": {
    "exceljs": {
      "unzipper": "0.12.5",
      "uuid": "^11.1.1"
    }
  }
}
```

Then regenerate the consumer lockfile and verify the resolved versions:

```sh
npm install --ignore-scripts
npm ls exceljs unzipper uuid --all
npm audit --omit=dev --audit-level=high
```

This is a temporary mitigation, not a library-level fix. Review the lockfile
diff and run the consumer's own integration tests before adoption; other
dependencies or newer advisories can change the result. Do not blindly
downgrade to `exceljs@1.7.0` or run `npm audit fix --force`.

### Observed results (2027-01-01)

Fresh isolated installs, npm audit with `--omit=dev --audit-level=high`:

| Exact package / scope | Default consumer | With consumer overrides |
| --- | --- | --- |
| Published `0.1.0-alpha.5` | 3 high, 1 moderate; exit 1 | 0 reported; exit 0 |
| Local tarball `0.1.0-alpha.6` at `5bab16f` (not published) | 3 high, 1 moderate; exit 1 | 0 reported; exit 0 |

The high findings included the transitive unzipper advisory and its dependent
packages; the table counts npm's findings, not independent vulnerabilities.
Both overridden installs resolved `unzipper@0.12.5` and `uuid@11.1.1`; each
compiled the bundled inventory-revenue intent, wrote a new XLSX and read back
the worksheet using Node 22.24.0. This smoke check is limited to that example;
it is not a guarantee for all workbooks, dependency trees or future advisories.

### Release candidate gate

`npm run check:consumer-audit` builds and packs the local candidate, installs it
in a new npm project without overrides or lifecycle scripts, checks the
resolved dependency tree, then runs the
production audit at the high-severity threshold. The same check is registered
as `prepublishOnly`, so ordinary `npm publish` stops before publication if the
consumer audit fails. This is separate from the repository audit and from
`npm run verify`, which remain unchanged. Do not bypass npm lifecycle scripts
when publishing. The command itself does not publish. Package inspection
accepts the single-package JSON formats emitted by npm 11 and npm 12;
an ambiguous or malformed package manifest fails closed. This does not
change the audit threshold or resolve the dependency findings.

### Dependency alternatives evaluated (2027-01-01)

The following experiments used locally packed alpha.6 files or isolated npm
lockfile-only installs. No dependency changes were adopted.

| Candidate | Observed result | Decision |
| --- | --- | --- |
| Pack with explicit npm shrinkwrap | Still 3 high and 1 moderate findings; resolves old unzipper and uuid | Not a consumer fix |
| Bundle ExcelJS with overridden dependencies | 0 audit findings, but npm ls rejects the out-of-range dependencies; archive grows from 88 kB to 6.4 MB | Reject |
| exceljs-hardened 5.2.0 | 0 audit findings in isolated lockfile; requires Node 20.19+ or 22.12+; registry metadata had no provenance attestation | Not a drop-in replacement; review upstream and compatibility before adoption |
| exceljs-community 5.4.0 | 4 moderate findings; requires Node 22.12+ | Does not preserve Node 20 support |

These are dated audit and metadata checks, not independent security reviews
or workbook compatibility proof for the alternate forks.

Keep issue #47 open until a compatible dependency solution protects ordinary
consumer installs without requiring root overrides. Verify a fresh consumer
tarball audit before another release, in addition to the existing repository
audit gate.

## Plan v1

`opensheet.plan.v1` is a closed discriminated union. Readers and adapters must fail closed on:

- unknown `schemaVersion`;
- unknown operation `kind`;
- unknown properties on the plan envelope or an operation.

The TypeScript validator (`assertSheetPlan`) is the runtime source of truth. Published JSON Schema is a portable approximation. Residual gaps are listed in [ADR 0002](decisions/0002-schema-validator-test-only.md).

## Adapter behavior

Unsupported operation kinds are not skipped, coerced, or partially applied. `preflightPlan` returns `unsupported_operation` or `unsupported_plan_version` and the in-memory adapter emits a `blocked` receipt without mutating caller-owned state.

The in-memory adapter also fails closed with a receipt for:

- `workbook_identity_mismatch` when `plan.target.workbook` does not equal the adapter workbook id;
- `missing_sheet` when an operation targets a sheet that does not exist and is not created earlier in the plan.

## Receipts and state digests

`opensheet.receipt.v1` binds `planDigest` to canonical JSON of the plan. The in-memory adapter’s `beforeDigest` / `afterDigest` are `digestJson(workbook)` over the adapter workbook object, not the normalized `opensheet.snapshot.v1` digest. Snapshot digests are a separate, sorted semantic view.

## Versioning policy after publication

After the first public prerelease:

- breaking plan changes require a new schema version or a major package release;
- new operation kinds require a new plan schema version;
- additive optional fields still need an explicit compatibility decision.

Until then, treat every export as unstable.

## Package identity

Schema `$id` values use `https://opensheet-ai.dev/schemas/...` as **identifiers**, not proof that the domain is hosted. Execution helpers are exported from `opensheet-ai/memory` and `opensheet-ai/xlsx`, not `"."`. The `.xlsx` adapter writes a new file; it does not claim round-trip of arbitrary workbooks, Google Sheets, or recalculation.

Canonical JSON is specified in [CANONICAL_JSON.md](CANONICAL_JSON.md). It is not RFC 8785.
