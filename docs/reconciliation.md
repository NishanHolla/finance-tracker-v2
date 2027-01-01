# Automatic classification and reconciliation

Run `npm run db:migrate` and `npm run db:generate` when upgrading. Restart an existing development server if it retained an older generated database client.

## Import workflow

Bank and card imports use the same workspace-scoped automatic review. Direct API imports review after committing their rows; bulk upload defers review until the batch finishes. A failed review leaves the import saved and records a retryable status under **Tags & rules → Reconciliation**.

Known Indian merchants and explicit accounting events are automatic fallbacks. Individual choices, explicit unmarked exceptions, saved narration rules and established classifications take priority. Each automatic result has a reason. Specific products take priority over general brand names: Instamart is groceries, dining markers are dining, and explicit District movie tickets are entertainment. Diamond District and payment-provider handles such as `@mairtel` are not app or utility identities. Corporate-only aliases can use a previously confirmed broad brand preference; ambiguous parent companies do not invent a product category.

The engine recognises bank-specific UPI, NEFT, IMPS and IFT references, including Union prefixes and IMPS PAY/REC variants. It matches exact INR amounts in opposite directions across bank accounts. Shared references or verified owned VPAs permit automatic matches; same-day amount-only pairs require confirmation. Known incompatible account holders prevent automatic ownership assumptions. VPA aliases are learned from shared-reference proof; contextual classifications are reevaluated when additional accounts reveal an ambiguous identity. A NEFT/IMPS/IFT marker alone does not identify a loan, self-transfer or card payment.

Card matching requires a real repayment credit, exact amount, compatible card identity and unambiguous receipt capacity. Same-day evidence is preferred; supported settlement delays can extend up to five days after the bank debit. Estimated source dates are not strong matching evidence. A receipt cannot be consumed twice. Explicit repayment formats include IFT, BBPS and broken/underscored payment-received NEFT narrations.

Receipt matching and purchase itemisation are distinct. A bank debit can be identified as a card payment and matched to a receipt while the prior billing statement is missing. Its spending remains a card bill with unitemised detail. When an appropriate preceding statement exists, its purchase categories enrich the bank bill. Bank amounts are counted once; the separate card-activity view is not added to bank cash spending.

Refunds require explicit reversal language or a unique matching purchase with remaining refundable capacity. Merchant credits are not automatically income. Card rewards remain separate from bank income. EMI principal/conversion entries are adjustments in purchase-date card activity; interest and processing fees remain charges. Billing detail includes instalment principal; a uniquely identified converted original purchase is excluded from that billing allocation. Recurring five-digit corporate credits can identify salary when monthly cadence and remitter evidence agree; repeated family or own-account credits do not establish salary.

## Reconciliation review

**Tags & rules → Reconciliation** shows unresolved eligible pairs. Each question displays both signed entries, account names, dates, source narrations and original-file links. Choose **Yes**, **Not related**, or **Later**. Confirmations and automatic matches can be undone in recent history. Rejected and undone pairs are suppressed; deferred questions are available through **Include deferred questions**. Newly available strong evidence can resolve a deferred question automatically.

Only unclassified entries without explicit individual exceptions trigger questions. Already-classified card bills may gain receipt/detail links silently. Unresolved financial matches stay out of narration review until their reconciliation is resolved or rejected. Remaining purpose questions are available in the persistent Narration review queue.

Automatic application uses workspace/account locks, bulk parameterised writes and database uniqueness constraints. It never changes source amounts, dates, directions or narrations. Matches, inference reasons and engine versions are recorded. Neither financial narrations nor personal owner aliases are sent to external models.

## Clear imports and reimport

At the bottom of a selected workspace, use **Clear imports · keep accounts and rules**. Type the displayed `CLEAR IMPORTS …` confirmation. This clears imported bank transactions, staged rows and card reports/matches while retaining:

- Accounts, owner identities, opening baselines and instruments.
- Tags, saved narration and payment-channel rules.
- Original PDFs in the statement library and object store.
- Audit/tax information, holdings, manual entries and other workspace setup.
- Durable reconciliation preferences and correction memory.

Before clearing, notes, individual tags, channel overrides and instrument selections are remembered by account and transaction fingerprint. They return when matching entries are imported again. Reimporting a duplicate into an existing ledger does not overwrite newer individual edits. An annotation whose source identity changed after a parser correction may need manual restoration from the settings backup; it is not assigned to an arbitrary similar transaction.

Use **Export setup and rules** for a private JSON backup, or **Import setup and rules** to restore one. Settings contain financial setup and user notes; keep the file private. Restoring an export maps accounts, tags and instruments into the selected workspace without importing ledger entries or credentials. Existing setup is preserved rather than overwritten.

The red **Reset workspace** action remains a separate full deletion. It removes accounts, rules, documents and originals; use the clear-imports action for routine reparsing.

## Validation

The normal suite includes merchant/financial-event negatives, reference and ambiguity tests, workspace isolation, receipt capacity, undo/reject/defer behaviour, and correction restoration after clearing.

Private PDF corpora stay outside the repository:

```sh
CARD_STATEMENT_ARCHIVE="/absolute/path/to/unlocked-card-pdfs" \
CARD_STATEMENT_EXPECTED_COUNT=80 \
npm test -- test/card-statement-archive.test.ts --maxWorkers=1 --minWorkers=1

BANK_STATEMENT_MANIFEST="/absolute/path/to/bank-manifest.json" \
npm test -- test/bank-statement-archive.test.ts --maxWorkers=1 --minWorkers=1

FINANCE_REPLAY_CORPUS="/absolute/path/to/private-replay-corpus.json" \
FINANCE_REPLAY_REPORT="/absolute/path/to/aggregate-report.json" \
npm test -- test/finance-replay.test.ts --maxWorkers=1 --minWorkers=1
```

The bank manifest contains `{file, sha256, rows}` objects. The optional replay corpus supplies accounts, narration rules and freshly parsed bank/card sources. Replay creates a temporary workspace inside a rolled-back transaction and exercises bank-first, card-first and shuffled imports, clearing/reimporting between phases. Aggregate reports omit names, narrations, file paths and monetary amounts. Source integrity and balance/summary checks are separate from classification coverage: genuinely ambiguous personal payments and blank source narrations remain unresolved.

Set `FINANCE_REPLAY_BULK=1` to prepare repeated ordering fixtures with bulk database inserts. This keeps the complete reconciliation, clearing, annotation restoration and financial-field assertions while avoiding per-file remote database round trips. Normal import-service behaviour is covered by the integration suite; omit this flag for end-to-end per-file service replay.

Issuer-route references: [SBI](https://www.sbicard.com/en/faq/neft-payment.page), [Axis](https://www.axis.bank.in/important-links/credit-card/card-services), [AU](https://www.au.bank.in/blogs/credit-card-bill-payment-options), [HDFC](https://www.hdfc.bank.in/credit-cards/services/credit-cards-bill-payment), [IDFC FIRST](https://www.idfcfirst.bank.in/personal-banking/payments/cc-bill-payment). Treat issuer destination evidence as a payment-purpose signal, not an arbitrary branch-code rule.
