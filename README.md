# Finance Tracker

A local personal-finance dashboard for bank accounts, cards, investments, gold and an all-time financial audit. Built with Next.js, React, TypeScript, Prisma and PostgreSQL. PDF parsing runs in the same Node.js application using Mozilla PDF.js; no Python service is required.

## Setup

Requires Node.js 22.13+ and PostgreSQL.

1. Run `npm ci`.
2. Copy `.env.example` to `.env` and enter your own database connection string locally. URL-encode special characters in credentials.
3. Run `npm run db:check`.
4. Run `npm run db:migrate` to apply the SQL migrations. Review migrations before applying them to an existing database.
5. Run `npm run dev` and open [localhost:3000](http://localhost:3000).

Next.js loads root `.env` files. Prisma CLI, scripts and tests explicitly load them with dotenv. Database credentials remain server-side. Do not use `NEXT_PUBLIC_` for secrets.

For Supabase on IPv4, use the **session pooler** host and `postgres.PROJECT_REF` username from the dashboard Connect dialog. The example enables certificate verification using `certs/supabase-ca.crt`. Replace every placeholder with your own project settings. Local PostgreSQL can use the local connection example instead.

`npm run typecheck`, `npm test` and `npm run build` verify the application. Database tests create isolated temporary fixtures and remove them afterwards; use a separate test database when possible. `npm run start -- --hostname 127.0.0.1` starts a production build locally.

Authentication is not implemented. Keep the running application on loopback until access control is added. A public source repository does not publish your database or local attachment directory.

## Workspaces and appearance

Use the **Workspace** dropdown at the top of every page to keep Personal, Business, Family or other finances separate. **New workspace** creates an empty workspace; **Edit workspace** changes its name and type. No email or login is required. Selection is remembered separately in each browser tab, so different workspaces can stay open side by side.

Accounts, transaction lists and totals, statement staging/imports, holdings, EMIs, goals, IOUs, gold quotes, audit figures/jobs/answers and supporting documents all follow the selected workspace. Switching resets open forms and parser previews. Own-account transfer detection stays inside one workspace: a transfer to another person's/business's workspace is not automatically treated as an internal transfer.

The server requires the `x-finance-workspace` header for financial endpoints. Browser requests attach it automatically, including attachment downloads. This selector organizes a trusted local installation; it does not provide login authentication or restrict which workspaces someone using the installation can choose.

Existing accounts keep their existing owner IDs. Previously global audit records and the gold quote move to the first existing workspace, and old statement staging follows its linked account where available. Unassigned staging belongs to the first workspace. The migration preserves financial data. Run `npm run db:migrate` after pulling these changes.

Use the **Dark mode / Light mode** button beside the workspace controls. The theme follows the system preference initially, then remembers your choice in this browser across workspaces and page reloads. Forms, parser previews, grids and charts share the selected theme.

## Bank statements and balances

Bank statements are the source of truth for transaction cash flows. Open **Statement Parser**, select an existing open bank account, upload a text-based bank PDF, review the parsed rows, and stage them. Then open **Transactions → Import reviewed rows** to import those saved rows into that same account.

Credit-card statements can be uploaded and reviewed as separate detail records. Explicitly link a card statement to an existing bank Card bills debit to enrich its category and merchant breakdown. Card detail never creates cash-ledger entries or additional spending. Missing detail remains ordinary card spending. See [Credit-card statement detail](docs/credit-card-statements.md). Manual transaction creation, editing, deletion, transfers and repayments are disabled through both current and compatibility API routes. EMI payment actions update the schedule only. Audit estimates and classifications do not create ledger entries.

Bank balances equal the opening balance plus all posted INR bank-statement credits minus debits. The opening amount must precede the imported history. Other currencies, pending, failed and reversed entries do not enter INR bank totals. Pagination does not limit balance calculations. Missing statement periods still mean incomplete balances; zero is not evidence that an account has no activity.

Existing transaction records remain as `LEGACY` and can be viewed under **Transactions → Legacy entries**. They are excluded from bank balances and the audit's statement flows. Re-import their original bank statements to establish verified entries. Old unassigned staging rows must be uploaded again so they are tied to an account ID. No migration deletes existing financial data.

Imports read saved staging rows by ID and reject rows assigned to a different account. Per-account fingerprints, account locks and database uniqueness protect retries and concurrent imports. Identity uses date, direction, amount and normalized narration; distinct transactions with completely identical values can collide and require investigation against the statement. Do not treat a successful parse as proof that every statement row was understood.

## Transfers between your own accounts

Import statements for both accounts. Equal opposite entries, in the same currency, for the same owner, within three days are considered candidates. A unique shared payment reference can match automatically during import. Amount/date coincidences and ambiguous matches require confirmation in **Transactions → Own-account transfers**.

Matching links the existing debit and credit atomically. It never creates extra financial entries or changes their amounts. Matched transfers are excluded from audit income and spending; each account's actual balance movement remains. Undoing a match restores both entries for review. One-sided entries remain unclassified until evidence is available.

Card bill payments can be classified separately in Audit. A bank payment does not reveal individual card purchases, refunds, current dues or available credit. Card/loan balances and EMI calculations are recorded estimates rather than verified current liabilities. Investment holdings and gold valuations are also separate from the cash ledger.

## Audit tracker

Open **Audit tracker** in the sidebar, or [/?tab=audit](http://localhost:3000/?tab=audit).

1. Enter an all-time opening date and opening cash, investments, provident fund and debts. Blank amounts stay unknown; enter zero deliberately.
2. Add jobs with date ranges, monthly gross pay, taxes, employee/employer PF and other deductions. Partial months use active calendar days. Actual salary months replace estimates. End the old schedule when pay changes.
3. Add independently documented income, tax, spending, valuation gains/losses, PF interest/withdrawals and other flows without repeating payroll amounts.
4. Enter closing cash, investments, PF and debts dated to the cutoff. The audit estimates implied spending from resources and changes in net worth. Employee PF remains an asset; employer PF adds compensation.
5. Classify imported bank entries as income, spending, tax, refunds, card bill payments or other movements. Unclassified deposits are not assumed to be earnings. Matched transfers are excluded automatically.
6. Review discrepancies and save explanations. Answers do not alter amounts; changed figures prompt review of earlier answers.

Salary slips, tax records, bank slips and PF documents can be attached as PDF/PNG/JPEG files up to 10 MB. Amounts are entered manually. Attachments do not become transactions. File bytes stay in ignored `local-data/audit/`, outside the public directory, with private filesystem permissions; metadata is in PostgreSQL. Back up this directory separately. No external OCR or model service processes documents.

Historical audits need independently dated investment and liability balances because the tracker stores latest valuations. The audit does not calculate tax liability, assume PF interest, or establish complete spending from bank statements alone.

## PDF parsing and investments

Server-side PDF extraction accepts text-based PDFs up to 10 MB and 300 pages. Files are parsed in memory. Supported bank layouts include positioned debit/credit columns, DR/CR or signed amounts, and debit/credit/balance columns. Unclear directions require review. Scanned, password-protected and unsupported layouts need an unlocked text-based copy or a supported format.

The holdings parser supports Upstox/NSDL-style reports. Full-report replacement removes positions missing from the newer report; partial merge retains them. Invalid batches roll back, stale dated replacements are rejected, and unsupported reports cannot silently empty the portfolio. Holdings reports establish investment quantities/valuations, not transaction cash flows. Gold settings use a manually entered INR-per-gram rate.

## Privacy and licensing

Keep credentials, financial PDFs, CSV exports and attachments outside Git. `.env`, `local-data/`, local exports and parser caches are ignored. Examples use synthetic data. Never publish a database backup or personal statement as a fixture.

Project code is licensed under **MIT + NO CLAUDE (MITNC-1.0)**; see [LICENSE](LICENSE). The frozen [upstream MITNC-1.0 text](https://github.com/the-shop/mitnc/blob/8dea197056e82416279401cd7223d6ff8ad0f198/versions/MITNC-1.0/LICENSE) is used with the project's copyright notice. This custom license is source-available and includes an exclusion; it is not the standard MIT license or an OSI open-source license. Third-party dependencies retain their own licenses.

## Demo workspace and historical insights

Run `npm run db:generate`, `npm run db:migrate`, then `npm run db:seed`. The seed creates **Demo — sample finances**, isolated from your own workspaces. Re-running it upserts the demonstration records rather than duplicating the same bank entries. All names, identifiers, amounts and documents are fictional.

The demo includes 18 months of bank entries, changing income, dining habits, subscriptions, travel spikes, refunds, linked and unmatched transfers, investments, gold, a fixed deposit, card/loan estimates, goals, IOUs, payroll schedules and actual months, audit adjustments, explanations and private PDF attachments. Download practice PDFs from Insights. Use **Demo Import Practice** for the bank PDF and **Demo Portfolio** for the holdings PDF.

Insights is the landing view: monthly income/outflows, recorded bank cash history, category composition and changes, weekday rhythm, a clickable spending calendar, top merchants and recurring-payment candidates. Filter by dates/account and drill into transactions. The same classification and spending-category controls power Insights and Audit. Unknown flows remain separate. Months without entries are not assumed to have complete statement coverage. Investment/loan/card valuations remain latest recorded estimates; the charts do not invent historical investment returns or itemized card purchases.

Bank PDF flow: **select workspace → select bank → upload → review → import → classify → insights**. Review and final import now share one atomic action; the staged-row importer remains available for previously saved previews. Wallets live under Accounts rather than needing their own navigation item.

Remaining modelling limits: full statement-period coverage and opening/closing-balance reconciliation need explicit statement-batch metadata; historical investment net worth needs dated valuations; bank-only ingestion cannot reveal cash purchases or card purchase detail. The audit remains the independent evidence/reconciliation view.

## Tags, narration rules and unmarked spending

Open **Tags & rules**, or click the tag beside an entry in Transactions, Insights or Audit. Create your own names (Salary, Gold, Stocks, Gym…) and choose what each means financially. Apply a tag only to that transaction, or save a contains-phrase narration rule for historical and future entries in this workspace. Matching ignores case and extra whitespace; previews show what will change. Individual exceptions win over rules; longer phrases win over broader phrases.

Cash-spending charts now include **Unmarked spending**: all bank debits except savings, investments, matched own-account transfers and explicit exclusions, less tagged refunds. Card payments, tax and loan repayments are named parts of this total, not extra amounts added again. Unknown incoming credits remain separate. Use the Unmarked spending filter in Insights to work through unexplained outflows.

Run `npm run db:generate` and `npm run db:migrate` after updating. `npm run db:seed` also adds fictional narration rules and individual exceptions to Demo. Restart an already-running development server after generating the updated client. See [tagging rules and accounting semantics](docs/tagging.md).

## Original PDFs in private object storage

The **Statements** library stores original bank/holdings PDFs in a private Supabase Storage bucket, with a separate `uploaded_statements` metadata table for names, ownership, accounts, periods and upload status. Files can be renamed, viewed as-is and downloaded. Viewing uses short-lived private links; display-name changes do not change the PDF bytes.

Add `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and optionally `SUPABASE_STATEMENTS_BUCKET` to the server `.env`, then run `npm run storage:setup` to create the private bucket. Restart the app after changing environment settings. [Full setup and data-flow instructions](docs/statement-storage.md).

Enable **Keep the original PDF** on an upload screen to retain it while parsing, or upload it directly to Statements without importing data. The option is off by default. Retained bank originals link to reviewed rows and imported transactions. PDFs uploaded before retention was added are not recoverable from parsed rows; local audit attachments remain local unless you explicitly upload them.

### Connection diagnostics

Run `npm run doctor` to check PostgreSQL connectivity, required tables, applied migrations, and the configured Supabase Storage API or S3 connection. It loads root development `.env` files with Next.js precedence, reports each check separately, and exits with a nonzero status on failure. It never prints credentials, uploads files, creates buckets, or changes database records. Storage is checked with metadata reads, not a test upload; write/download permissions are not exercised.

To browse stored PDFs in Cyberduck, import the reusable [Supabase connection profile](docs/cyberduck/Supabase.cyberduckprofile) after replacing its project and region placeholders. Follow the [Cyberduck setup instructions](docs/statement-storage.md#browse-originals-with-cyberduck). Keep personalized profiles and credentials outside the repository.
