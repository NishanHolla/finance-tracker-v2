# Demo spending-channel practice

Run `npm run db:seed`, select the **Demo** workspace and refresh Insights. Open **Spending → Spending by channel**. The seed adds recurring channel fixtures across the 18-month demonstration period. They use fixed financial subcategories and contain no real financial details.

Search **CHANNEL PRACTICE** in Transactions to isolate examples. For narration or debit-card linking details, open the classification editor. Payment channel corrections can be made directly in Transactions or Insights → Explore. Choose **Auto** to restore detection.

## Normal channel examples

- **UPI:** UPI/P2M tiffin payments and VPA grocery payments from different bank accounts.
- **Bank transfers:** NEFT education payments and IMPS repairs.
- **Cash:** ATM withdrawals recorded as cash outflows for this demonstration. They do not establish how cash was later spent; reclassifying them as transfers excludes them from spending.
- **Debit cards:** POS pharmacy purchases linked to the River shopping debit card, alongside the existing examples using several debit cards.
- **Credit-card bill payments:** existing recurring, partial, unassigned and historical payments. Their channel is detected from the payment rail; ambiguous rails remain unmarked.
- **Unmarked:** incomplete channel narrations that require review even though their spending category is known.

UPI, NEFT, POS and ATM reversal/refund credits demonstrate negative channel contributions. Refunds are assigned spending subcategories so they reduce spending rather than appear as income. Outgoing own-account UPI transfers and additional NEFT investment contributions demonstrate that recognized channels do not override exclusion from spending.

## Intentionally incorrect or incomplete detection

The following fictional scenarios occur in the most recent three demo months (future-dated rows are not seeded). Search the exact **REVIEW** code. Expected channels are documented here rather than appended to the narration, because adding a channel keyword to a narration would change detection.

| Search | Automatic result | Correct channel for the fictional scenario | Why it needs review |
| --- | --- | --- | --- |
| REVIEW A | UPI | Bank transfers | A stationery merchant's name includes UPI, while the actual payment is NEFT. |
| REVIEW B | Debit cards | Bank transfers | POS is a tuition reference; this fictional payment used net banking. |
| REVIEW C | Cash | Bank transfers | ATM is part of the venue name; this fictional payment is NEFT. |
| REVIEW D | Bank transfers | Debit cards | A misleading NEFT text appears in a physical-card receipt. Optionally link the shopping debit card afterwards. |
| REVIEW E | Unmarked | Cash | A market receipt has no channel evidence. |
| REVIEW F | Unmarked | UPI | A merchant settlement has no channel evidence. |

These examples start with **no manual channel override**, so you can correct them yourself. Re-running the seed inserts missing rows without clearing existing channel corrections. Explicitly choosing **Unmarked** tests a manual exception; choosing **Auto** removes that exception. Transaction-only corrections do not create a rule. Choose matching-narration scope and preview the phrase to apply a correction to matching historical entries and future imports. Saved channel rules are also preserved when seeding again.

Seeding preserves other workspaces. Since the seed runs outside the browser, use **Refresh** in Insights to replace cached totals after seeding.
