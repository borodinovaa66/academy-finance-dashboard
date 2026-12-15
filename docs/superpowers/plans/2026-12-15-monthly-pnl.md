# Monthly management P&L

User authorized implementation and publication on the existing finance platform. Retain the existing light design, six sections, personal accounts and shared month selection. Do not contact accounting or colleagues.

## Design

Add a dedicated authenticated `/cabinet/pnl/YYYY-MM` page and `/api/cabinet/pnl?month=YYYY-MM`. Reuse existing Node server, role checks and navigation. Use plain JavaScript, CSS and accessible SVG; no new dependencies. Existing `#pnl` links open the same report, preserving the month. Each month has its own copyable address, previous/next links and annual month strip.

Use existing private monthly revenue catalog for historical gross revenue and plans. Import only aggregated October/November accrual calculations from the reviewed December 8 working sources into private `pnl-months.json`. They remain preliminary, with net profit explicitly distinguished from closed profit. Two existing tax scenarios change only the estimated tax/profit. No bank payments or budgets become actual accrual expenses. Unknown values stay null. Reject inconsistent models; withhold stale models when the revenue catalog changes. No payroll names in this report or public Git.

Show: net revenue, accrued operating costs, provisional net profit and margin; prior-month changes and same-month-prior-year when comparable evidence exists; gross revenue history, profit history, profit bridge, cost composition and an exact P&L table. Explain the missing prior-year evidence and missing cost models in place. Show the reporting period, source version, assumptions and source links. Printable page and keyboard/mobile navigation.

## Implementation

1. Snapshot production hashes and relevant local state; preserve unrelated uncommitted expense work.
2. Build private aggregate source with provenance and cent-level reconciliation.
3. Test calculations, unknowns, stale models, scenarios, missing/zero baselines and period isolation; implement `src/pnl.js`.
4. Add authenticated page/API routes, section navigation, page markup/styles/renderer. Test deep links, month switching and legacy menu paths.
5. Review data/security/UI; run Node suite and syntax checks, local UI preview.
6. Deploy only the explicit changed files with expected-hash checks, backup, atomic replace, health check and rollback. Preserve accounts, financial records, sync workers and unrelated sources.
7. Verify owner login, protected data, November/October/January/December and month links live; report the real published URL and source limitations.
