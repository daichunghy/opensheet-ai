# Update a copy of a local XLSX workbook

Use `apply-xlsx --in` to preview changes to a supported local workbook, then
write a separate output with `--apply`. The adapter rebuilds the output from
its supported workbook model; it is not a general-purpose Excel editor.

## Try it with the Vietnamese shift KPI example

From the repository root on Node 20 or 22, generate a sample input and
compile a second plan that changes daily revenue from 48,200,000 to
49,500,000 VND:

```bash
npm ci
npm run build
work=$(mktemp -d)
intent=examples/vn-shift-kpis/intent.json
node dist/cli.js compile "$intent" > "$work/base-plan.json"
node dist/cli.js apply-xlsx "$work/base-plan.json" --out "$work/base.xlsx" --apply
node -e '
  const fs = require("node:fs");
  const intent = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  intent.kpis.find(kpi => kpi.code === "DAILY_REVENUE").actual = 49500000;
  console.log(JSON.stringify(intent));
' "$intent" > "$work/updated-intent.json"
node dist/cli.js compile "$work/updated-intent.json" > "$work/update-plan.json"
```

Preview against the existing workbook. Pass one `--allow-sheet` flag for
each input worksheet's exact name, including any sheets not touched by the
plan. The flag is a workbook acceptance check, not a filter that drops
other sheets.

```bash
node dist/cli.js apply-xlsx "$work/update-plan.json" \
  --in "$work/base.xlsx" --out "$work/updated.xlsx" \
  --allow-sheet "KPI ca bán hàng"
```

Look for receipt status `dry-run` and equal `beforeDigest` and `afterDigest`.
No `updated.xlsx` is written. Review the operations and values in
`update-plan.json`; the dry-run receipt does not show the changed cell values.
When satisfied, repeat with `--apply`:

```bash
node dist/cli.js apply-xlsx "$work/update-plan.json" \
  --in "$work/base.xlsx" --out "$work/updated.xlsx" \
  --allow-sheet "KPI ca bán hàng" --apply
```

Look for `applied`, then open the `KPI ca bán hàng` sheet in both files.
Cell `C2` is numeric `48200000` in `base.xlsx` and `49500000` in
`updated.xlsx`. Keep a separate output path rather than overwriting the input.

## If the preview is blocked

The CLI exits with status 1 and writes a `blocked` receipt to stdout. Check
`findings` before retrying:

| Finding | What to check |
| --- | --- |
| `sheet_allowlist_required` | Pass an explicit worksheet allowlist when using `--in`. |
| `sheet_not_allowed` | Check the exact input sheet names and authorize only the workbook you intend to use. |
| `xlsx_input_read_failed` | Check that the file exists, is readable, and is a valid XLSX archive. |
| `unsupported_workbook_feature` | Keep the original; use a separate compatible copy if its unsupported features are not needed. |

The local `.xlsx` adapter reports `xlsx_input_read_failed` when an existing
input workbook cannot be opened. This is deliberately separate from
`unsupported_workbook_feature`: a missing, unreadable, or invalid archive is
an input-read failure, while a readable workbook containing a feature that the
v1 round-trip path cannot preserve remains an unsupported-feature finding.

The TypeScript adapter result exposes a separate `diagnostic` object. The CLI
prints the receipt only; look for the code and message in `findings`. The
typed diagnostic has this shape:

```json
{
  "type": "xlsx_input_read_failure",
  "code": "xlsx_input_read_failed",
  "reason": "missing | unreadable | invalid_workbook",
  "path": "/absolute/or/caller-supplied/input.xlsx",
  "message": "Input workbook read failed ..."
}
```

This diagnostic is local adapter evidence only. It does not prove Excel
desktop compatibility, Google Sheets connectivity, formula recalculation, or
successful recovery of a damaged workbook.
