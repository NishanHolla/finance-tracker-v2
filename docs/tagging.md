# Financial tags and narration rules

## What users do

Create a tag such as Salary, Gold, Stocks, Savings or Gym. Give it a financial meaning independently of its display name: income, savings, investment, spending/refund, tax, card payment, loan repayment or explicit exclusion.

Click a transaction's tag in Transactions, Insights or Audit. Choose:

- **Only this transaction**: store an individual selection in the database.
- **Matching narrations, now and in future**: store a literal contains-phrase rule. Case, Unicode compatibility forms and repeated whitespace are normalized. A preview shows existing matches, individual exceptions and protected transfers before saving.

The phrase matches the actual bank narration, not an inferred merchant name. Prefer a stable employer/merchant phrase over a changing payment reference. Rules belong to the selected workspace, never to all workspaces.

## Deterministic resolution

1. Matched own-account transfers retain their protected financial meaning.
2. An individual transaction selection wins over narration rules. An explicit unmarked selection blocks rules for that entry.
3. Without an individual selection, the longest eligible contains-phrase rule wins. A direction-specific rule wins a tie, then the most recently updated rule, then its ID.
4. Existing audit classifications are preserved as fallback when no new selection or rule applies.
5. Otherwise, a debit is unmarked spending and a credit is unmarked incoming money.

Income tags only apply to credits. Tax/card/loan payment tags only apply to debits. A spending tag on a credit marks a refund. Savings and investment tags can apply to either direction, so a capital return is not automatically income. Rule previews and final resolution use the same matching logic.

Saving a rule from an entry removes that entry's previous individual exception so it follows the rule. Other individual exceptions remain. **Use narration rules instead** removes an individual choice; **Leave this entry unmarked** creates an exception. Editing/disabling/deleting rules recalculates historical views and future imports without changing source amounts or dates. Deleting a tag removes rules/selections using it; those entries fall back to remaining rules or older classifications. Legacy generic many-to-many labels are preserved, and a tag with such links cannot be deleted through this UI.

## Spending arithmetic

For posted INR bank-statement rows:

- Cash spending includes all debits except savings, investment movements, matched own-account transfers and explicit exclusions.
- It includes unmarked debits. Tagging must not make unknown outflows disappear.
- Tagged expense refunds reduce spending.
- Tax, card bill payments and loan repayments are included once as named parts of cash spending; they are not added on top of the same total again.
- Income credits do not count as negative spending. Unknown credits remain unknown incoming money.
- Savings/investment credits are not automatically earnings.
- Legacy, pending, reversed and failed rows remain outside the verified INR chart totals.

Charts split cash spending into marked and unmarked portions and include Unmarked spending in category views. The independent wealth audit still distinguishes cash outflows from confirmed consumption: paying debt reduces a liability, so it must not be counted as an additional wealth loss. Bank bill payments do not reveal individual card purchases.

## Storage and application

Tags are workspace-owned records. NarrationTagRule stores phrase, normalized phrase, direction, enabled state and tag. TransactionTagSelection stores one primary financial tag (or an explicit unmarked exception) per transaction. Existing generic label links are retained for compatibility.

Rules are resolved from the database for all transaction, Insights and Audit reads, including transactions imported later. Derived rule assignments are not copied into individual overrides: otherwise an old match would incorrectly block rule edits. One primary financial tag prevents contradictory financial meanings and double counting; generic free-form secondary labels can be added separately if needed.

Default tag templates are created once per workspace. Deleting a default tag does not cause it to reappear on every refresh. Tags & rules provides management, match counts, previews and enable/disable controls. No real employer narration is preconfigured in personal workspaces. The seed illustrates the feature only inside Demo, with fictional salary/stock/dining/savings rules and transaction exceptions.

## Fixed categories and subcategories

New classifications use one of Income, Spending, Savings, Investments, or Transfers, with a fixed subcategory catalogue. Each transaction retains one primary classification; individual choices override narration rules. Custom catalogue create/edit/delete endpoints now reject changes. Existing custom selections and rules remain intact for review rather than being silently reassigned. Reclassify their transactions or narration rules using the current catalogue. Fixed defaults are filled idempotently for existing workspaces.

Investment purchases also contribute to the savings chart line. Savings/investment credits are withdrawals or redemptions rather than income. Spending credits represent refunds. Asset-sale income subcategories record proceeds, not taxable gains; use tax documents to determine cost basis and taxable profit. Transfers, loan receipts and recoveries are outside earned income and spending. Each category has an Other option; the catalogue is intentionally finite rather than exhaustive free text.

## Import suggestions

After a bank statement import, a review dialog groups unclassified entries by suggested narration phrase and direction. Built-in literal keyword patterns cover payroll/stipends, dividends/interest, common food, grocery, transport, utility and subscription merchants, and selected investment providers. These are suggestions only. Ambiguous or unknown narrations can be assigned manually in the same dialog.

Confirm a fixed subcategory for the displayed entries, or edit the phrase, preview workspace-wide historical matches, and save a narration rule for future imports. Individual choices, existing rules, legacy classifications, explicit unmarked exceptions and protected transfers are not replaced by default suggestions. Group-only confirmation is atomic. Skipping does not change the ledger; reopen suggestions from the import page while that import remains in view. Re-imported duplicates are eligible for review if they remain unclassified. No statement text is sent to an external classification service.
