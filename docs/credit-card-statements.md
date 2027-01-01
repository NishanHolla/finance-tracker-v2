# Credit-card statement detail

Bank statements remain the source for cash balances and spending totals. Optional credit-card statements add detail to existing bill payments. Missing statements never block a workspace or remove spending.

1. Add the credit-card account under Accounts & cards.
2. Open Upload statement, select **Credit-card statement → bill detail only**, choose the card and upload a PDF.
3. Review dates, INR amounts and directions. Debit means purchases/fees; Credit means refunds, rewards or repayments. Supported issuer layouts use statement columns, debit/credit markers, HDFC credit signs, or Jupiter/SuperMoney credit colours. Wrapped narrations, transaction times, card sections and supplementary currency/EMI fields are retained. HSBC dates without years use the printed statement period, including earlier transaction dates; SBI undated tax rows and SuperMoney charges sharing a date remain separate entries with a shared-date flag. Unknown layouts leave unsigned directions for review. Scans and encrypted PDFs require an unlocked text-based copy; unfamiliar layouts may need another format. Foreign-currency amounts remain supplementary detail alongside the billed INR amount.
4. Save the reviewed card entries. Retaining the original PDF in private storage is optional.
5. Open **Documents & statements → Credit-card bill detail**. Classify the separate card entries; saved narration rules also apply. For a refund, choose its Spending subcategory. For a repayment, choose Transfers. Unreviewed credits are excluded from the itemised breakdown, and recognised payment-received credits are treated as repayments.
6. Bank debits whose narration contains a verified card-payment IFSC are classified as **Card bills** automatically: SBI `SBIN00CARDS`, AU `AUBL0CCARDS`, Axis `UTIB0000400`, and HSBC `HSBC0400002`. Explicit bill/payment wording and `CheQ Credit Card` narrations are also recognized. Individual choices, narration rules, prior classifications and protected transfers take precedence. Generic CSB and Utkarsh IFSCs are not included because a card-payment-specific code has not been verified. Other bank debits can still be classified manually as **Spending → Card bills**.
7. Explicitly link the bank bill in the card statement panel. Link the correct period/card yourself; matching is not inferred from dates or amounts.

The IFSC allowlist is grounded in issuer instructions: [SBI Card NEFT](https://www.sbicard.com/en/faq/neft-payment.page), [AU bill payment](https://www.au.bank.in/credit-cards-bill-payment), [Axis bill payment](https://www.axis.bank.in/payments/pay/credit-card-bill-payments), and [HSBC credit-card bill payment](https://www.hsbc.bank.in/ways-to-bank/online-banking/payments/credit-card/).

Each statement can enrich several bank payments, including instalments; a bank payment accepts one statement. Detail coverage is capped across every linked payment and allocated proportionally, including payments outside the selected date or bank filter, so partial views cannot count the same purchases twice. A bill assigned to a specific card cannot be linked to another card's statement. Overlapping entries cannot enrich two bills for the same card. Imports skip rows already saved for the same credit-card account and workspace, then save the remaining rows. Matching uses date, debit/credit direction, INR amount and normalised narration. Repeated identical-looking rows printed within one statement retain occurrence numbers so distinct purchases are preserved. Results show imported and skipped counts. Retrying a retained PDF reuses its existing report and appends only new entries, preserving classifications and bill links. A partly overlapping report contains only its newly imported entries; review the reports before linking them to bills. Unlinking a statement restores the original bill breakdown without deleting anything.

## Calculations

Card entries are stored in `card_statements` and `card_statement_lines`, separately from `transactions`. No bank balances, available credit, audit income, or cash-ledger entries change when card detail is uploaded or linked. Card income or investment tags describe detail only; they do not create bank income/investment flows.

A ₹10,000 bank bill with ₹7,000 net itemised spending becomes ₹7,000 of card merchant/category detail and ₹3,000 of **Card bills (unitemised)**. Without a linked statement, the entire bill stays ordinary Card bills spending. Unknown card debits appear as Unmarked spending; individually classified refunds reduce their spending category. Repayments and other non-spending classifications are excluded from the itemised breakdown.

If the net statement spending exceeds the bank payment, categories are allocated proportionally to the payment. For example, ₹12,000 net purchases against a ₹6,000 payment contribute half their amounts to the payment's breakdown. This is a cash-spending allocation, not a claim that particular purchases were paid in full. If net spending is zero or negative, the payment remains unitemised. Rounding is reconciled to the exact payment total.

Insights retains the bank payment date, spending channel, instrument and total. It uses the linked detail for categories, merchants, and marked/unmarked splits. Original card amounts and purchase dates stay visible separately. A bank transaction reclassified away from Card bills stops using the linked detail; the panel flags the inactive link. Refresh Insights after changes; cache revisions also invalidate old chart results.

## Setup

Run `npm run db:migrate` when updating an existing installation. `npm run dev` and `npm run build` regenerate the Prisma client before starting. Restart an already running server after schema/client generation; the old process retains its loaded client even when the database migration succeeds. You can also regenerate explicitly with `npm run db:generate`. Original PDFs use the existing private Supabase bucket; no additional bucket is required. The database document-kind constraint must include `CREDIT_CARD`; `npm run doctor` checks the supported document types as well as migrations and Storage connectivity. Workspace reset also removes the separate card statements and lines.

## Reconciliation chart

Insights → Spending and Accounts & cards show **Credit-card spending reconciled**, with Pie and Bars options. The percentage is the sum of allocated statement detail divided by recorded Card bills debits, weighted by rupees and respecting the selected dates and paying bank. Partial coverage contributes only its allocated amount. Missing or unlinked statements contribute zero coverage but remain fully included in spending. No bills means no percentage, rather than 100%.

Chart selections open the corresponding original bank bills in Explore. A partial bill can appear in both selections. Full/partial/uncovered bill counts are shown separately from the amount percentage. Unmarked purchases can be covered by a statement; coverage is separate from categorisation. Proportional allocations and unreviewed credits remain flagged for review, and coverage is not a certification that statement balances reconcile exactly.

## Bulk upload and deferred narration review

Use **Upload statements** to select a bank account or credit card, then choose up to 50 PDFs (10 MB each). The upload icon beside an eligible account in Accounts opens this page with that instrument selected. Closed credit-card accounts can still receive historical detail; bank ledger imports require an open bank account.

Each file has its own display name, optional dates, parser preview, original-PDF link and status. **Parse queued files** processes them sequentially. Review each preview and correct or discard uncertain rows, then **Import reviewed / ready files** imports every eligible file. An unreadable file does not stop the rest. Successful files are not processed again; retries retain the existing duplicate protections. **Stop after current file** lets the current request finish before pausing. Card files remain individual reports and are linked to bank bills separately after import.

Original-file retention applies to files parsed next. Names and dates for retained originals are captured at parsing; use Statements to rename saved originals later. Files and edited rows waiting for import remain only in the open page. Imported rows, archived originals and pending classifications are saved on the server. Switching instruments clears only the local queue after confirmation.

After importing a batch, narration review opens for that instrument, including unfinished earlier imports. **Finish later — keep pending narrations** closes review without discarding work. Return through **Tags & rules → Narration review**, the upload-page Resume link, or Transactions → Resume narration review. Filter by bank/card and account. The queue is derived from stored unclassified entries, so it survives navigation, reloads and server restarts without storing statement content in browser storage.

Review groups show up to ten examples but apply to all eligible entries in the group (up to 5,000 per assignment; larger groups remain for the next pass). Skipping a group defers it only for the current review. Individual choices, explicit unmarked exceptions, legacy classifications and automatic/protected transfers are preserved. A narration rule preview includes bank and card matches across the workspace, even when the queue is filtered to one account. Saved rules continue to classify future matching imports.

## Parser verification

For supported layouts, parsing verifies debit and credit totals against the printed statement summary and checks transaction amount/narration cell coverage. A mismatch blocks that file before archival/import; other files in a batch can still continue. SBI grey entries carry an explicit purchase-summary exclusion flag and are reconciled separately from the published purchases figure. Source-blank narrations are flagged and retained with their date and amount, rather than inventing merchant details. A confirmed zero-activity statement can be saved with its period and no entries; different empty periods are deduplicated separately.

Source page/row, card ending, time, payment mode, supplementary fields and shared-date flags are stored in each card line's optional `sourceDetails` JSON column. They remain separate from narration text used by classification rules. Run the additive migration when updating.

Synthetic layout, colour extraction and import tests run with the normal test suite. To audit a private folder recursively without committing statement fixtures:

```sh
CARD_STATEMENT_ARCHIVE="/absolute/path/to/unlocked-statements" \
CARD_STATEMENT_EXPECTED_COUNT=80 \
npm test -- test/card-statement-archive.test.ts --maxWorkers=1 --minWorkers=1
```

The count is optional. Tests freshly extract every PDF and check issuer recognition, source coverage, summary reconciliation, directions, import readiness and metadata validation. They perform no imports or uploads. Set `CARD_STATEMENT_AUDIT_REPORT` to an absolute JSON output path to save a report containing counts and verification results, without filenames, narrations or monetary amounts. Unsupported documents fail rather than passing as empty statements.

## Missing transaction dates and caption filtering

Card-section captions are excluded as complete lines, including the cardholder Name field that appears beside an Axis card number. Names printed inside a real transaction narration remain intact.

SBI amount rows without a printed date are retained without borrowing the date of a nearby cashback/payment. An undated tax can use the date of one uniquely matched, dated fee on the same page when the fee explicitly prints the identical tax amount. This is recorded as `dateBasis: RELATED_FEE`, with the related source row and an inferred-date flag. If there is no unique dated parent, the parser uses the printed statement end date with `dateBasis: STATEMENT_END` and an estimated-date flag. It does not claim that this is the exact transaction date. Missing both a reliable parent and a statement period blocks import rather than guessing.

The preview marks inferred/estimated dates beside the date and in its review notes; saved card detail keeps these warnings. Selecting a replacement date during preview records `dateBasis: USER_REVIEWED` while preserving that the original date cell was blank. The metadata lives in the existing JSON source-details column; no additional migration is needed.

## Card activity in Insights

Insights has two separate sources: **Bank cash flows** and **Credit-card activity**. The card source includes all imported card statements, even when not linked to a bank payment, with an **All credit cards** option and individual card filters. It uses card transaction dates for monthly charges, classified refunds, net spending, categories, merchants and habits. Repayments, rewards and unreviewed credits are shown separately; rewards never become cash income in this view. Only classified merchant refunds reduce net purchases. Overlapping reports are deduplicated by card and occurrence-aware fingerprint; matching entries on different cards stay separate.

Bank cash flows continue to use recorded bank amounts and payment dates. Linked statements supply category and merchant allocations without adding the purchases as extra cash spending. Changing the Insights source or card creates a separate encrypted browser-cache entry. The response schema version invalidates earlier chart payloads. PDF exports preserve the selected source and card.

`card_statement_payments` stores the bank payments linked to each report. Its migration backfills earlier single-payment links; the original `billTransactionId` remains a compatibility pointer to the first payment. Workspace ownership applies to the report and every payment, a payment can belong to only one report, and reset/deletion cascades remove the links. Run `npm run db:generate` and `npm run db:migrate` when upgrading.

Payment matching requires an explicit repayment receipt on the card statement, an exact INR amount and a nearby bank debit, with a shared reference, card identity or an unambiguous bank-bill/receipt match. Competing matches, missing prior billing periods and dates more than 35 days after the preceding statement stay unresolved. A receipt identifies the card; the preceding billing statement supplies the purchase detail. Amount differences are left for review. The matcher does not infer that arbitrary transfers or payments made through CRED are card bills.
