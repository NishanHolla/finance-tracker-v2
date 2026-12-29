# Finance Tracker flow

## Primary journey

1. Select a workspace: Personal, Business, Family or Demo.
2. Add its accounts once, with an opening balance and opening date.
3. Upload a bank statement, review the parsed rows, then import in one action.
4. Review unmatched transfers and classify external flows. Give living expenses/refunds a spending category.
5. Use Insights to see trends and follow a pattern back to its actual entries.
6. Use Audit to compare independent earnings, tax, PF and wealth evidence with the bank ledger.

Accounts, Transactions, Insights and Audit answer different questions: what exists, what moved, what repeats, and what is unexplained. Holdings, EMIs, goals and money owed are supporting views.

## Simplifications made

- Insights opens first, instead of an empty account inventory.
- Upload, review and final import form a single journey; users no longer need to understand a separate statement database.
- The old saved-row importer remains for earlier previews.
- Wallets use Accounts rather than a duplicate navigation item.
- Insights and Audit share one classification/category control.
- Navigation links preserve the selected view in the URL.
- Demo data belongs to one clearly labelled workspace, with no real identifiers or financial documents.

## Important distinctions

- Internal transfers affect individual account cash, but are not earnings or spending.
- Investments are asset movements, not living expenses.
- Bank card-bill payments reveal payments, not individual card purchases or current card dues.
- A salary slip estimate is independent audit evidence; it must not post a duplicate bank transaction.
- Goal progress is earmarking, not a new asset or extra account balance.
- A holdings valuation is a latest snapshot, not an investment cash-flow record.
- No imported entries in a month does not prove zero activity or complete coverage.

## Remaining gaps

- Original PDFs and optional manually entered periods can now be retained in Statements, with provenance links on reviewed/imported rows. Statement batches still need verified opening/closing balances and a reconciliation result before any historical period can be labelled complete.
- Opening balances need an explicit effective-date rule, especially for accounts entered long after they were opened.
- Historical investment/net-worth charts require dated holdings/price and liability snapshots. Current values cannot be backfilled into history honestly.
- Bank-only ingestion cannot identify the detail of cash purchases or individual card purchases. Those remain missing evidence, not inferred transactions.
- Budgets and anomaly acknowledgement are useful next steps after classifications and statement coverage become reliable.

The implemented charts therefore show recorded bank cash and classified flows, with visible unknowns and gaps. Pattern headlines are descriptive observations, not conclusions about complete finances.


## Financial tags

Transactions, Insights and Audit share the same tag picker. One primary financial tag defines the meaning of an entry. A saved contains-phrase narration rule applies to matching historical and future transactions in its workspace; individual selections or explicit unmarked exceptions win over rules. Longer phrases win over broader phrases. Own-account transfers retain their protected financial meaning.

Cash-spending charts include unmarked debits rather than hiding them. Savings, investments and own-account transfers are excluded; tagged refunds reduce spending. Card bills, tax and repayments are named parts of cash spending, not extra amounts added to it again. The independent wealth audit continues to distinguish debt principal from consumption. See [the full tagging design](tagging.md).
