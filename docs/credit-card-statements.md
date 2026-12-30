# Credit-card statement detail

Bank statements remain the source for cash balances and spending totals. Optional credit-card statements add detail to existing bill payments. Missing statements never block a workspace or remove spending.

1. Add the credit-card account under Accounts & cards.
2. Open Upload statement, select **Credit-card statement → bill detail only**, choose the card and upload a PDF.
3. Review dates, INR amounts and directions. Debit means purchases/fees; Credit means refunds, rewards or repayments. Unsigned amounts are left for review; the bulk purchase action is an explicit review choice. Text PDFs with complete dates, explicit DR/CR markers or debit/credit columns are supported. Scans, encrypted PDFs and unfamiliar layouts may need another format. Foreign-currency conversions require review.
4. Save the reviewed card entries. Retaining the original PDF in private storage is optional.
5. Open **Documents & statements → Credit-card bill detail**. Classify the separate card entries; saved narration rules also apply. For a refund, choose its Spending subcategory. For a repayment, choose Transfers. Unreviewed credits are excluded from the itemised breakdown, and recognised payment-received credits are treated as repayments.
6. Classify the corresponding bank debit as **Spending → Card bills**, then explicitly link that bill in the card statement panel. Link the correct period/card yourself; matching is not inferred from dates or amounts.

Each statement currently enriches one bank bill, and a bill accepts one statement. A bill assigned to a specific card cannot be linked to another card's statement. Overlapping entries cannot enrich two bills for the same card. Repeat imports of the same reviewed rows are deduplicated. Unlinking a statement restores the original bill breakdown without deleting anything.

## Calculations

Card entries are stored in `card_statements` and `card_statement_lines`, separately from `transactions`. No bank balances, available credit, audit income, or cash-ledger entries change when card detail is uploaded or linked. Card income or investment tags describe detail only; they do not create bank income/investment flows.

A ₹10,000 bank bill with ₹7,000 net itemised spending becomes ₹7,000 of card merchant/category detail and ₹3,000 of **Card bills (unitemised)**. Without a linked statement, the entire bill stays ordinary Card bills spending. Unknown card debits appear as Unmarked spending; individually classified refunds reduce their spending category. Repayments and other non-spending classifications are excluded from the itemised breakdown.

If the net statement spending exceeds the bank payment, categories are allocated proportionally to the payment. For example, ₹12,000 net purchases against a ₹6,000 payment contribute half their amounts to the payment's breakdown. This is a cash-spending allocation, not a claim that particular purchases were paid in full. If net spending is zero or negative, the payment remains unitemised. Rounding is reconciled to the exact payment total.

Insights retains the bank payment date, spending channel, instrument and total. It uses the linked detail for categories, merchants, and marked/unmarked splits. Original card amounts and purchase dates stay visible separately. A bank transaction reclassified away from Card bills stops using the linked detail; the panel flags the inactive link. Refresh Insights after changes; cache revisions also invalidate old chart results.

## Setup

Run `npm run db:migrate` and `npm run db:generate` when updating an existing installation. Original PDFs use the existing private Supabase bucket; no additional bucket is required. Workspace reset also removes the separate card statements and lines.

## Reconciliation chart

Insights → Spending and Accounts & cards show **Credit-card spending reconciled**, with Pie and Bars options. The percentage is the sum of allocated statement detail divided by recorded Card bills debits, weighted by rupees and respecting the selected dates and paying bank. Partial coverage contributes only its allocated amount. Missing or unlinked statements contribute zero coverage but remain fully included in spending. No bills means no percentage, rather than 100%.

Chart selections open the corresponding original bank bills in Explore. A partial bill can appear in both selections. Full/partial/uncovered bill counts are shown separately from the amount percentage. Unmarked purchases can be covered by a statement; coverage is separate from categorisation. Proportional allocations and unreviewed credits remain flagged for review, and coverage is not a certification that statement balances reconcile exactly.

## Bulk upload and deferred narration review

Use **Upload statements** to select a bank account or credit card, then choose up to 50 PDFs (10 MB each). The upload icon beside an eligible account in Accounts opens this page with that instrument selected. Closed credit-card accounts can still receive historical detail; bank ledger imports require an open bank account.

Each file has its own display name, optional dates, parser preview, original-PDF link and status. **Parse queued files** processes them sequentially. Review each preview and correct or discard uncertain rows, then **Import reviewed / ready files** imports every eligible file. An unreadable file does not stop the rest. Successful files are not processed again; retries retain the existing duplicate protections. **Stop after current file** lets the current request finish before pausing. Card files remain individual reports and are linked to bank bills separately after import.

Original-file retention applies to files parsed next. Names and dates for retained originals are captured at parsing; use Statements to rename saved originals later. Files and edited rows waiting for import remain only in the open page. Imported rows, archived originals and pending classifications are saved on the server. Switching instruments clears only the local queue after confirmation.

After importing a batch, narration review opens for that instrument, including unfinished earlier imports. **Finish later — keep pending narrations** closes review without discarding work. Return through **Tags & rules → Narration review**, the upload-page Resume link, or Transactions → Resume narration review. Filter by bank/card and account. The queue is derived from stored unclassified entries, so it survives navigation, reloads and server restarts without storing statement content in browser storage.

Review groups show up to ten examples but apply to all eligible entries in the group (up to 5,000 per assignment; larger groups remain for the next pass). Skipping a group defers it only for the current review. Individual choices, explicit unmarked exceptions, legacy classifications and automatic/protected transfers are preserved. A narration rule preview includes bank and card matches across the workspace, even when the queue is filtered to one account. Saved rules continue to classify future matching imports.
