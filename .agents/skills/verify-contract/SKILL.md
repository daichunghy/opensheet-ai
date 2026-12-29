---
name: verify-contract
description: Verify changes to OpenSheet-AI against determinism, untrusted-input validation, literal/formula separation, non-mutating dry-run boundaries, and npm run verify.
---

# Verify OpenSheet-AI

Use this skill before completing any change in `daichunghy/opensheet-ai`.

## Steps

1. Confirm non-negotiable boundaries:
   - Core (`src/core/`) stays deterministic: no network access, credentials, model calls, or wall-clock time in planning functions.
   - Core must not import `exceljs` (keep execution boundaries inside `src/adapters/`).
   - Validate before policy evaluation, and evaluate policy before execution.
   - Separate literal values from formulas; never infer a formula from a string prefix.
   - Dry-run must remain non-mutating and adapters must not mutate caller-owned state.
2. Add negative or regression coverage for every contract, policy, or execution-boundary change.
3. Run the full verification gate:
   ```bash
   npm run verify
   ```
   (Covers typecheck, build, tests, schema reconciliation, error references, budget, pack, secrets, CLI smoke, clean-room, conformance, quickstart, agent contract, and release-candidate checks.)
4. Keep external-adapter, adoption, dependency-audit, and production claims fail-closed until backed by verified evidence.
