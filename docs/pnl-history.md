# Historical monthly P&L sources

The protected P&L API can read optional `private/pnl-history.json` (schema version 1). Only aggregate financial fields are returned. Source documents, correspondence and personal rows must stay outside the public repository.

`months[YYYY-MM].primary` supports two explicit pairs: `dividend_proxy` / `olga_hybrid` and `onec_report` / `onec_main`. Each requires a source date, income, operating expenses, taxes, total expenses, result and named aggregate expense rows. Rows must reconcile to operating expenses; operating expenses plus tax must reconcile to total expenses; income minus total expenses must reconcile to result. A two-kopeck tolerance accommodates independently rounded source cells. Historical source income is separate from the product revenue register. Invalid sources withhold their result. Modern accrual models retain priority.

Historical dividend calculations have a separate `dividends` block. Recorded amounts in source columns do not establish personal receipt or the earning period. Empty cells stay unknown; the API never derives a payable balance or marks an unverified personal payout as confirmed. Internal business-account transfers are labelled explicitly and are not added to recorded owner payments.

Historical result comparisons require matching methods. Optional `comparisonGroup` on modern monthly models also prevents growth calculations across incompatible cutoff revisions. The UI explains method boundaries, shows source dates and keeps the annual total uncalculated. Historical tax amounts are fixed source values; modern USN scenarios do not modify them.

Deploy historical aggregates atomically with the P&L reader and UI, and update a modern month's revenue register and profit model together. Protect the API with existing financial roles, retain backups and verify account/business-record digests. Use `node --test tests/*.test.js` and check representative historical, accrual and missing months after deployment.
