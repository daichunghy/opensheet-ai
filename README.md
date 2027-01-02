# OpenSheet-AI

OpenSheet-AI turns a typed spreadsheet change into a validated plan, a dry-run receipt, or a new `.xlsx` file. It is for agents and tools that need a deterministic write boundary instead of sending model output directly to a workbook.

The project is deliberately not another spreadsheet chatbot or a direct-write MCP server. Model providers, MCP servers, Excel, Google Sheets, ERP connectors, and quantitative engines belong at the edges. The core remains deterministic and testable without credentials, network access, or an LLM.

**Status:** Public alpha. [npm](https://www.npmjs.com/package/opensheet-ai) lists `0.1.0-alpha.5` as of 2026-12-19; check the registry for current versions. No external consumer repository or pilot was verified as of 2026-09-06.

**Scope:** Deterministic planning, policy evaluation, receipts, in-memory execution, and a greenfield `.xlsx` adapter. The project does not claim Google Sheets or Excel desktop integration, formula recalculation, SEM, ERP, payment, or production adoption.

## Install from npm

**Dependency notice:** the repository's lockfile and npm overrides do not
protect downstream installations. An ordinary consumer install of the current
alpha can resolve high-severity ExcelJS transitive advisories. Read the
[consumer dependency audit and mitigation](https://github.com/daichunghy/opensheet-ai/blob/main/docs/COMPATIBILITY.md#consumer-dependency-audit-note-47)
before installing or processing workbooks. This remains an alpha, not a
production security guarantee.

Install the public alpha from the npm registry:

```bash
npm install opensheet-ai@alpha
```

The published `0.1.0-alpha.5` tarball includes the packaged examples, so the
shortest first result is:

```bash
npm install --save-exact opensheet-ai@0.1.0-alpha.5
npx opensheet-ai preview node_modules/opensheet-ai/examples/inventory-revenue/intent.json --format text
```

This prints the plan, receipt status, and next step before writing a workbook.
Check registry metadata before recording a consumer install as evidence.

## Verify from source

```bash
git clone --branch v0.1.0-alpha.5 https://github.com/daichunghy/opensheet-ai.git
cd opensheet-ai
npm ci
npm run verify
```

The package targets Node.js 20 and 22. The GitHub repository is the source of truth for the release, compatibility notes, and issue reporting.

Support and first-run questions: [`.github/SUPPORT.md`](.github/SUPPORT.md) or [GitHub Discussions](https://github.com/daichunghy/opensheet-ai/discussions).
For a consented human walkthrough, use the [35-minute session invite](docs/sessions/INVITE-EN.md)
and [session protocol](docs/sessions/PROTOCOL.md).

The shortest route to a concrete artifact is the [first-use walkthrough](docs/first-use.md).

## What is included

- versioned `opensheet.plan.v1` operation contract;
- typed separation between values and formulas;
- strict A1-range parsing, structured error codes, and plan validation;
- default-deny formula policy with operation and cell budgets;
- adapter capability preflight, workbook snapshots, preconditions, and opt-in idempotent replay;
- deterministic canonical JSON and SHA-256 plan and receipt verification;
- immutable in-memory adapter with dry-run and execution receipts;
- CLI for compile, validate, in-memory preview/apply, greenfield `.xlsx` apply, and receipt verification;
- research modules (scale bank, gap map) plus a KPI threshold table.

The **greenfield `.xlsx` writer** (`opensheet-ai/xlsx`, ExcelJS) writes a new file. Missing or unreadable inputs are reported as `xlsx_input_read_failed`; see the [input diagnostics](docs/XLSX_INPUT_DIAGNOSTICS.md) for details. Review the output before relying on it. The project does not claim Google Sheets, Excel desktop, or formula recalculation.

The package targets Node.js 20 and 22 (`engines.node` is `>=20 <23`). Execution helpers live on `opensheet-ai/memory` and `opensheet-ai/xlsx`, not the root export.

## Quick start from source

Run these commands from a checkout of the repository:

```bash
npm install
npm run verify
npm run build

node dist/cli.js compile examples/scale-bank.json
node dist/cli.js compile examples/gap-map.json
```

Validate or preview a compiled plan:

```bash
node dist/cli.js compile examples/scale-bank.json > /tmp/opensheet-plan.json
node dist/cli.js validate /tmp/opensheet-plan.json
node dist/cli.js apply-memory /tmp/opensheet-plan.json
```

`apply-memory` prints the receipt. Add `--apply` to execute a cloned workbook instead of dry-run, and `--print-workbook` to include the workbook object. A blocked receipt still goes to stdout, but the command exits with code 1 so automation can stop; an applied or successful dry-run receipt exits with code 0.

Vietnamese quickstart (next alpha candidate): [ba KPI bàn giao ca bán hàng](examples/vn-shift-kpis/guide.md)
shows how to run the installed tarball CLI, preview numeric VND inputs, and
export a new XLSX without replacing an existing output. The published
`0.1.0-alpha.5` archive does not include this example. Follow the candidate
tarball guide, or [try the published inventory example](https://github.com/daichunghy/opensheet-ai/blob/main/docs/first-use.md#start-with-the-published-package).

## Library example

```ts
import { compileScaleBank } from "opensheet-ai";
import { createEmptyWorkbook, memoryAdapter } from "opensheet-ai/memory";

const compiled = compileScaleBank({
  module: "scale-bank",
  version: 1,
  workbook: "research-demo",
  constructs: [
    {
      code: "TRUST",
      name: "Trust",
      scale: { min: 1, max: 5 },
      items: [{ code: "TRUST1", text: "I trust this service." }],
    },
  ],
});

const result = memoryAdapter.preview(compiled.plan, createEmptyWorkbook("research-demo"), {
  now: () => "2026-08-22T00:00:00.000Z",
});

console.log(result.receipt);
```

## Product boundary

OpenSheet-AI plans and governs mutations. The `.xlsx` adapter writes a new workbook from a validated plan and reads it back. It does not parse natural language, call model APIs, connect to Google Sheets, recalculate formulas, run SEM, or synchronize ERP/payment systems.

This alpha proves local/package behavior through `npm run verify`, including schema reconciliation, clean-room installation, CLI smoke tests, conformance fixtures, and local quickstart sessions. Those checks are not evidence of external users or production integrations.

See [quick start](docs/QUICKSTART.md), [the product specification](docs/PRODUCT_SPEC.md), [architecture](docs/ARCHITECTURE.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), [compatibility](docs/COMPATIBILITY.md), [threat model](docs/THREAT_MODEL.md), and [landscape research](docs/research/2026-08-22-landscape.md).

Agent-assisted changes follow the [verification map](docs/agent-verification-map.md) and [evaluation protocol](docs/agent-evaluation-protocol.md). Run `npm run agent-eval -- OS-01` for a manifest-backed local acceptance task.

The current local evidence is recorded in the [agent scaling checkpoint](docs/agent-scaling-checkpoint.md).

## Who this is for

- Operators who rebuild the same spreadsheet deliverables by hand and want a
  reviewable, versioned plan with a dry-run receipt instead of one-shot
  generation.
- Agent builders who need a deterministic spreadsheet layer behind a model
  frontend.
- Not a fit if you need Google Sheets, Excel desktop writes, or formula
  recalculation in this alpha.

If a dry-run receipt caught a wrong range for you, star the repository. It
helps other operators find the protocol.

Release history: [CHANGELOG.md](CHANGELOG.md).

## License

Apache-2.0. See [LICENSE](LICENSE).
