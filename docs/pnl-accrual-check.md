# Accrual reconciliation on the monthly P&L page

The optional private `pnl-accrual-check.json` file adds a dated reconciliation of posted expenses to the existing authenticated monthly P&L response. It does not overwrite historical reports, dividend calculations or preliminary scenarios. Financial source data remains excluded from Git.

The reader returns an explicit aggregate allowlist, validates month uniqueness, cost reconciliation and partial payroll coverage. Unknown payroll and tax postings remain null. A missing source hides the optional panel; an invalid source produces a warning without replacing valid P&L data.

Overhead and production costs enter once. Closing transfers to profit and loss accounts are not additional costs. Gross payroll includes withheld employee income tax; employer contributions and payroll are components of overhead, never additions to its total. Direct corrections outside the originating cost accounts are included separately when evidenced by the ledger.

Posted quarterly tax entries are displayed as postings, not a monthly tax allocation. Book sales, VAT and other income are available for reconciliation only: they do not automatically replace service revenue recognized when a student receives module access. The panel must not imply that a posted ledger is complete or that net profit is closed.

Validation: `node --test`; production publication checks existing source hashes and business records, stages the new reader with the existing sources, and rolls back on health or authorization failure.
