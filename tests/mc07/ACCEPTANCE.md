# MC07 acceptance — run on a disposable MC06 database copy
Requires project dependencies, generated Prisma client and actual Electron application.
Do not migrate production until all applicable checks pass. Source-only tests do not establish runtime acceptance.

1. Register customer and supplier with receivable and payable openings (two currencies), reload and compare exact statement to signed paper record. No cash or stock effect.
2. Repeat submission, concurrent retry, incorrect branch, insufficient permissions, unknown currency/rate and invalid amount; no duplicate or partial postings.
3. Settle each direction partially and fully; loan/advance, correction, duplicate retry, receipt with source, exact balance and cash movement.
4. Digital sales/purchase return: original invoice, quantity cap, partial repeat, inventory movement, credit, refund, correction, print.
5. Paper return: opening/source reference, exact amount/cost, warehouse stock, repeat/over-return rejection, linked correction; verify both parties and all records.
6. Attach valid JPEG/PNG to posted document; re-open and print; duplicate, wrong scope, spoofed MIME, corrupt data, over-limit rejected. Restore backup copy and re-open evidence.
7. Compare dashboard balances against statement (including negative balances), paper profit impact and correction, reporting amounts grouped by currency/purpose/direction.
8. Reconcile trial balance, cash, inventory, each journal and audit; verify no source mutation or duplicate cash effect; investigate all warnings.
9. Check all 3 locales, RTL, accessible keyboard navigation, printer preview, PDF and physical printer.
10. Test PowerShell preflight on clean MC06 and on changed files, backup/rollback on a sacrificial copy; verify app startup, generated Prisma and migrations before real installation.

Known limits: no fully paid cash-only legacy paper returns, unsupported lot/serial/expiry/damaged/variance and unrestricted FX cases; digital posted-return cancellation not implemented; only bounded JPEG/PNG evidence for supported documents; no claim of full audit-chain verification. Generic trial-balance reversal warnings remain conservative.
