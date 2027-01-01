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

## Supported region

India is the active region across workspaces. The shared header shows India with INR; USA, UK and Singapore are disabled Coming soon entries. Region selection does not convert existing balances or alter data. The tax page is explicitly scoped to India, Indian financial years and old/new regime selection; it remains a manual estimator requiring verified brackets. Statutory year-specific calculations are not implied by the region selector.

## Payment instruments and activity distributions

Financial accounts continue to own balances and statement transactions. Payment instruments are separate card records: multiple debit cards may link to the same bank account, while credit cards link to credit-card accounts. Each card stores its name, optional last four digits and network, active status, manually verified benefits and notes. No balances are duplicated, and full card numbers or credentials are not stored.

Classify bill payments as Spending → Card bills. Reopen an entry's tag editor to link the receiving credit card. Other outgoing payments may link to a debit card on that transaction's bank account. These per-transaction links are independent of financial tags and narration rules; narration rules do not infer which card was used. Closed instruments remain selectable for historical attribution. Existing credit-card accounts require adding a card instrument to appear in instrument distributions; no personal card details are guessed.

Insights shows activity by account (entry count or gross credits plus debits), bill amounts by paying bank, and bill amounts/counts by receiving credit card, with an Unassigned card bucket. Activity volume includes transfers and is not spending. Bank statements remain the financial source; itemized card purchases and current issuer benefit terms are not inferred.

## Browser chart cache

Insights payloads use AES-256-GCM encryption through Web Crypto with a fresh random IV per write and authenticated cache-key, release and timestamp metadata. The non-extractable key is stored as a CryptoKey in IndexedDB on this browser. This protects against casual plaintext inspection of cached payloads; it does not protect against code running on the same origin, a compromised browser/profile or an attacker with access to both the browser data and key. Cache metadata (workspace/filter keys, timestamps and release identifiers) is not encrypted.

The Next.js configuration fingerprints application/library sources, package/config files and database identity (without passwords). A changed fingerprint clears old cached payloads and keys on the next app load; a schema-version upgrade also removes previous plaintext responses. Older running tabs cannot reinstate their cache after a newer generation activates. Production updates require rebuilding/reloading; development source changes require restarting the dev server to recompute the release fingerprint. Cache expiration remains three days. Refresh bypasses cached data. Browser storage or encryption failures fall back to server reads rather than plaintext persistence.

## Demo chart scenarios

The idempotent seed populates only the reserved fictional Demo workspace. It includes three active bank accounts with observed activity plus an import-practice account, two fictional providers, four debit instruments (two on the same bank account), and three credit instruments including a closed historical card. Recurring bank narrations demonstrate separate paying-bank and receiving-card distributions, partial payments and unassigned bills. Purchases use different debit instruments while remaining in their spending subcategories. Benefits are explicitly fictional.

The 18-month activity includes a salary rise, irregular bonus/dividends/freelance credits, household spending, entertainment, seasonal travel, refunds, mutual-fund/gold contributions, emergency savings, own-account transfers and unmarked entries. Pending and legacy examples stay outside verified posted-bank charts. Refresh Insights after running `npm run db:seed` because seeding occurs outside the browser's cache-invalidation path. No financial statement files are automatically uploaded to cloud storage by the seed.

## Insights structure and chart semantics

Insights is organized into Overview, Spending, Accounts & cards, Habits and Explore. Sticky date/account filters include rolling periods and Indian financial-year presets, with compact expandable filters on mobile. Practice downloads and coverage explanations are collapsed by default. Distribution views default to ranked bars; optional pies show amounts and positive-total percentages, with negative net refunds listed separately. Semantic flow colours and deterministic category/account/instrument colours stay consistent across periods.

Overview offers monthly flow lines or columns with individual series visibility, disjoint allocations, savings allocation rate and combined/per-account recorded cash. Savings allocation rate is savings contributions plus investment purchases divided by recorded income, undefined without positive income; it is not retained income or investment return. The allocation remainder is arithmetic, not an identifiable transaction or bank balance. Spending categories reconcile to monthly totals through an Other categories segment. Merchant rankings offer amount/frequency controls and exclude card bills, tax and loan payments by default.

Account/card views include gross activity or entry counts, payments by paying bank and receiving credit card, monthly payments by credit card and explicitly attributed debit-card use. Chart selections open filtered source entries; unassigned credit-card bills have a direct review action. Missing records are not inferred to be zero activity. The calendar labels months/weekdays and distinguishes no observations, zero net spending and refund days.

Percentage-growth headlines are withheld while statement coverage is unverified. Equal-length calendar windows with some transactions do not establish comparable coverage. Raw recorded spending totals for selected and previous periods remain visible with their limitation. The chart-response schema version forces a refetch of incompatible browser payloads. Tests cover this comparison restriction, zero-income allocation rates, card attribution/reconciliation and negative refunds.

## Application frame and visual system

A shared branded header provides workspace management, region selection, theme switching and statement upload across pages. Dashboard navigation uses grouped icon links, breadcrumbs and an expandable mobile menu. Account records and payment-card details have separate views so card tiles do not obscure the account register. Card benefits and explanatory bank-transaction notes are available through expandable details. The footer credits Nishan Holla in BLR.

The app frame uses a shared light/dark palette, Geist typography, outlined vector icons, consistent controls and data-table surfaces. Loading cards distinguish pending requests from empty collections. Keyboard focus, skip-to-content and labelled icon controls support navigation without a pointer. The Insights content and chart components are kept separate from these non-Insights page styles.

## Insights PDF export

Download PDF exports the current Insights view, selected period/account and current chart settings as a local A4 report. The report includes workspace/context metadata, visible summaries and charts, and numbered pages. It does not upload data to a PDF service. Explore exports only the currently rendered entries and states the displayed/matching counts. Long sections are paginated as images; report text inside screenshots is not selectable.

Export cancels if the privacy shield is activated, the view/filter settings change or the component unmounts. The privacy screen reads “Nothing to see here” and retains the explicit Show finances action.

## Spending by channel

Insights → Spending includes a combined ranked-bar distribution with an optional pie view for UPI, debit cards, bank transfers, cash and unmarked. The five signed channel totals reconcile to net recorded spending: refunds reduce their channel, while savings/investments and matched own-account transfers remain excluded. Zero channels remain visible in the legend. Pie percentages use positive amounts and cannot represent negative net-refund slices.

Channels are independent metadata, not new financial tags. Transaction-specific corrections take priority; null means automatic detection and explicit UNMARKED means intentionally unmarked. Credit-card bill payment is a financial classification, not a payment channel: channel detection identifies the rail (UPI/VPA, bank transfer, cash/ATM, or debit card) when there is evidence, otherwise it remains unmarked. Merchant names alone do not identify payment channels. Credit-card bills are bank payment dates/amounts, not itemized card purchases. Cash withdrawals cannot identify downstream cash purchases and are excluded if classified as transfers.

Select a channel to explore its entries. Payment channel controls in Explore, Transactions and the classification dialog save corrections in `transactions.paymentChannelOverride`, preserving narration, amount, instrument link and financial category. Auto restores detection. The API checks workspace ownership and only updates posted bank-statement outflows/refunds; protected own-account transfers cannot be turned into spending through a channel change. Successful corrections invalidate the browser chart cache. No channel narration rule is created by an individual correction.

## Demo channel correction practice

The seed includes recurring UPI/VPA payments, NEFT/IMPS spending, ATM withdrawals, POS purchases and refund/reversal credits. Search CHANNEL PRACTICE to find them. The recent three-month REVIEW A–F examples intentionally retain ambiguous or misleading narration detection, with expected corrections documented in [the demo channel guide](demo-spending-channels.md). Existing channel overrides are preserved when seeding again; the examples never rewrite detection rules to force their expected answer. Refresh Insights after seeding to replace browser-cached totals.

## Saved payment-channel rules

A channel correction now offers transaction-only or matching-narration scope. Matching is literal contains, normalized with NFKC, lowercasing and collapsed whitespace. A preview shows historical matches, individual exceptions, protected entries and matches won by more specific rules before confirmation. A saved rule applies on subsequent reads to historical records and future imports in the same workspace; amounts, financial tags and instrument links are not rewritten.

Individual channel overrides (including explicit UNMARKED) win. Enabled narration rules follow, ordered by longest phrase, direction specificity, newest update and deterministic ID tie-break; built-in classification/instrument/narration detection is the fallback. Rules apply to outgoing bank payments and classified spending refunds, never ordinary income credits or matched own-account transfers. Saving a rule from a transaction clears that transaction's individual override so it follows the rule; other overrides are preserved. Use rules / auto clears an individual exception while retaining eligible saved rules.

Manage saved rules in Tags & rules → Channel rules: preview/edit, disable/enable or delete. Disabling/deleting recalculates matching views through remaining rules and automatic detection, without clearing individual corrections. Channel rules are separate from category narration rules and scoped to the workspace through the backend. Mutation requests invalidate cached chart responses; the response schema version also changes for this feature.

## Automatic classification and reconciliation

Imports apply recognised merchant/event defaults after explicit choices and saved rules. Proven own-account and card-receipt matches run before remaining narration questions. Reconciliation has persistent confirm/reject/defer/undo decisions, separate receipt and itemisation coverage, and a reset-safe reimport path. See [reconciliation.md](reconciliation.md) for matching evidence, precedence, clearing behaviour and validation.
