# Changelog

All notable changes are documented here, newest first. Entries mirror the tagged releases (dates UTC); the release page for each tag carries the same text plus its assets.

## [Unreleased]

- Prepared a Vietnamese shift-KPI walkthrough for the installed package,
  including a numeric VND fixture, readable preview, XLSX export, and a
  packaged expected-cell matrix. The candidate version is 0.1.0-alpha.6;
  no registry version or dist-tag has been changed.
- Extended the clean-room tarball check to exercise the installed CLI,
  compare all KPI values and statuses after XLSX read-back, verify dry-run
  digests and reject an existing destination without modifying its bytes.
- Added a release-gate regression for the packaged expected-cell fixture.
  Runtime verification is required before publication.
- Added a read-only published-alpha install probe and optional CI evidence
  export of the exact tested tarball, receipts and synthetic KPI workbook.

- Added inventory/revenue and service-quality scale-bank examples with
  deterministic previews, memory dry-runs, and new XLSX output examples.
- Added a direct `preview <intent.json>` CLI path that returns the compiled
  plan, digest, and non-mutating memory receipt without an intermediate file.
- Added optional `preview --format text` output with intent/source, plan
  summary, receipt status, and next-step guidance; JSON remains the default
  and typed-intent validation is unchanged.
- Added ready-to-open inventory/revenue and service-quality `.xlsx` examples
  with a `Read me` sheet, formula-driven KPI status, and visible scale-bank
  metadata. These remain demonstration artifacts, not native-runtime evidence.
- Added release/update/rollback guidance. This entry is not a published
  version and does not add native Excel or Google Sheets support.

## [v0.1.0-alpha.4](https://github.com/daichunghy/opensheet-ai/releases/tag/v0.1.0-alpha.4) — 2026-08-23

Current public source alpha. Package, tag, README, support page, examples, pack check, and main are synchronized at v0.1.0-alpha.4. The clean-clone verify path passes and the tarball now includes examples. npm registry publication remains pending OTP verification; external adoption is not claimed.

## [v0.1.0-alpha.3](https://github.com/daichunghy/opensheet-ai/releases/tag/v0.1.0-alpha.3) — 2026-08-23

Current public source alpha. Package, tag, README, and main now share v0.1.0-alpha.3. Clean-clone npm ci and npm run verify pass. npm registry publication remains pending OTP verification; GitHub tag is the supported path. External adoption is not claimed.

## [v0.1.0-alpha.2](https://github.com/daichunghy/opensheet-ai/releases/tag/v0.1.0-alpha.2) — 2026-08-23

Current public source alpha. The GitHub tag is verified by npm ci and npm run verify from a clean clone. The npm package is prepared but registry publication is pending npm OTP verification. The release claims only deterministic plans, policy gates, receipts, in-memory execution, and a greenfield XLSX adapter; external integration and adoption remain unproven.

## [v0.1.0-alpha.1](https://github.com/daichunghy/opensheet-ai/releases/tag/v0.1.0-alpha.1) — 2026-08-23

Public alpha. Deterministic plans, policy gates, receipts, in-memory execution, and a greenfield XLSX adapter. This release does not claim Google Sheets, Excel desktop, formula recalculation, SEM, ERP, payment, or production adoption. Verify with npm run verify; external quickstart evidence is not yet recorded.
