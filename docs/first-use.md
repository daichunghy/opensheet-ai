# First use: turn one typed change into a workbook artifact

The first useful result is a reproducible local run that turns a typed intent
into a validated plan, a dry-run receipt, and a new `.xlsx` file. No model API,
spreadsheet account, or existing workbook is required for this path.

## Start with the published package

Use Node.js 20 or 22 in a new directory. You do not need to clone this repo.
This example reviews a synthetic inventory and revenue table before it
writes anything.

```bash
npm install --save-exact opensheet-ai@0.1.0-alpha.5
npx --no-install opensheet-ai preview node_modules/opensheet-ai/examples/inventory-revenue/intent.json --format text
```

Look for `Receipt status: dry-run` and `Workbook state: unchanged`. The
example plans 6 operations across 46 cells on the `Inventory Revenue` sheet.
To save a new workbook after reviewing the plan, run:

```bash
npx --no-install opensheet-ai compile node_modules/opensheet-ai/examples/inventory-revenue/intent.json > inventory-plan.json
npx --no-install opensheet-ai validate inventory-plan.json
npx --no-install opensheet-ai apply-xlsx inventory-plan.json --out inventory-review.xlsx --apply
```

Open `inventory-review.xlsx` and check cells `C3` and `F3`: daily revenue is
the number `48200000` VND/day, and its status is `watch`. The new workbook
contains the plan's literal values; it does not recalculate the linked
[illustrative sample workbook](../examples/inventory-revenue/guide.md).
If the output file already exists, choose a different filename rather than
overwriting it for this walkthrough.

## Work from a source checkout

```bash
npm ci
npm run first-use
node dist/cli.js compile examples/scale-bank.json > /tmp/opensheet-plan.json
node dist/cli.js validate /tmp/opensheet-plan.json
node dist/cli.js apply-memory /tmp/opensheet-plan.json
node dist/cli.js apply-xlsx /tmp/opensheet-plan.json \
  --out /tmp/opensheet-first-use.xlsx --apply
```

The expected checkpoints are:

- the plan validates as `opensheet.plan.v1` and prints a digest;
- the in-memory path returns a `dry-run` receipt;
- the `.xlsx` adapter creates a new file whose literal cells match the plan.

This walkthrough creates a new workbook. To work with a supported existing
local `.xlsx`, see the [XLSX input notes](XLSX_INPUT_DIAGNOSTICS.md).
The adapter does not connect to Google Sheets or Excel Desktop, recalculate
formulas, parse natural language, or estimate research models.

## What to report

Record the package/tag, Node version, time to the first artifact, first error,
and whether the generated workbook was useful for a real task. Use the
[first-use feedback form](https://github.com/daichunghy/opensheet-ai/issues/new?template=first-use.md)
without attaching private workbook data or credentials.

This path proves a local adapter workflow. It does not prove external users,
production spreadsheet integrations, or statistical validity.

For package release, consumer updates, and rollback, see
[release-and-rollback.md](release-and-rollback.md).
