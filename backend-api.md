# API reference

The application is local-only until authentication is implemented. Routes return JSON; PDF and attachment endpoints use multipart forms.

| Endpoint | Purpose |
| --- | --- |
| `/api/v1/workspaces` | List/create/rename local finance workspaces |
| `/api/v1/accounts` | Account metadata and server-calculated balances |
| `/api/v1/transactions` | Read bank-statement ledger; `source=LEGACY` reads retained legacy records |
| `/api/statement-parser/upload` | Parse bank PDF using `file` and selected bank `accountId` |
| `/api/statement-parser/ingest` | Stage reviewed bank rows with `accountId` |
| `/api/v1/statement-transactions` | Read staging rows for `target_account_id`; POST selected `statement_id` values to import |
| `/api/v1/bank-transfers` | Read candidates/matches; POST `debitId` and `creditId` to confirm, or `action=unlink` and `group` to undo |
| `/api/v1/audit` | Read reconciliation; save profile, jobs, actual months, adjustments, classifications and explanations |
| `/api/v1/audit/documents` | Upload private supporting files |
| `/api/v1/audit/documents/[id]` | Download/delete supporting file |
| `/api/holdings-parser/upload` | Parse a holdings valuation report |
| `/api/v1/holdings` | Read/update investment positions |
| `/api/v1/gold-rate` | Read/set INR-per-gram rate |
| `/api/v1/emis` | Track schedules; payment action updates schedule only |
| `/api/v1/goals` | Track savings goals |
| `/api/v1/splitwise` | Track informal IOUs |

Manual transaction POST/PUT/DELETE and manual transfer/repayment POST return 405, including compatibility routes without `/v1`. Statement imports accept saved row IDs rather than trusting amounts in the request. Credit-card targets are rejected server-side.

Example import after staging:

```json
{"target_account_id": 1, "transactions": [{"statement_id": 1}]}
```

IDs in this example are placeholders. Use the IDs returned for the selected bank account. An import is atomic and duplicate-safe. See the README for balance, transfer-matching and statement-coverage limitations.

Financial requests must include `x-finance-workspace: WORKSPACE_ID`; missing or unknown selections return 400/404. IDs in payloads cannot move records into another workspace. The users compatibility endpoint exposes the same workspace operations. Workspaces are local organizational profiles, without logins.

### Financial tags

- `GET /api/v1/tags` returns the selected workspace's tag catalogue and rules; `?overview=1` adds resolved use counts.
- `POST /api/v1/tags/preview` previews a contains-phrase rule (`phrase`, `direction`, `tagId`, optional `transactionId` / `ruleId`).
- `POST /api/v1/tags` accepts `createTag`, `updateTag`, `deleteTag`, `assign`, `clear`, `inherit`, `saveRule`, `toggleRule`, and `deleteRule` actions.
- `assign` takes `transactionId` plus `tagId` (or `newTag`). `scope=NARRATION` also takes a `phrase` and `direction` and makes that entry follow the saved rule. Otherwise it creates an individual override.
- `clear` creates an explicit unmarked exception; `inherit` removes the exception so narration rules/earlier classifications apply again.

All endpoints require `x-finance-workspace`. Financial amounts and bank narrations are immutable; tagging only changes their interpretation. See `docs/tagging.md` for precedence and chart arithmetic.

### Original statement library

- `GET /api/v1/statements` lists workspace-owned metadata; `?configuration=1` returns storage configuration status without returning secrets.
- `POST /api/v1/statements` accepts multipart `file`, `kind` (`BANK` or `HOLDINGS`), optional `accountId`, editable `name`, `periodStart`, `periodEnd`. This archives a PDF only; it does not post financial entries.
- `GET /api/v1/statements/[id]` reads one metadata record.
- `PATCH /api/v1/statements/[id]` changes the display `name`/period without moving or editing the original object.
- `GET /api/v1/statements/[id]/access` returns a five-minute private viewing link; `?download=1` issues a named download link.
- Bank and holdings parser multipart requests accept `saveOriginal=true`, `name`, `periodStart`, `periodEnd`. Parser responses include saved `statement` metadata when retention is selected. Bank parsing returns `{rows, statement?, reused?}`.
- Reviewed bank ingestion can carry `sourceStatementId`. The server verifies the retained original belongs to the workspace and bank account before linking source rows.

All operations require `x-finance-workspace`. Storage keys stay server-side. Private-bucket objects are not exposed through permanent public URLs. See `docs/statement-storage.md`.

### Payment-channel narration rules

- `GET /api/v1/channel-rules`: workspace-owned rules, including disabled rules.
- `POST /api/v1/channel-rules/preview`: preview `{channel, phrase, direction, transactionId?, id?, enabled?}` against posted bank entries. Returns affected matches, individual exceptions, protected entries, precedence conflicts and sample rows. Matching ignores case and repeated whitespace.
- `POST /api/v1/channel-rules`: `{action:"save", ...ruleFields}` creates/updates a rule; `toggle` takes `{id, enabled}`, and `delete` takes `{id}`. All mutations are workspace-scoped. Save with `transactionId` clears only that entry's individual channel exception and requires the rule to win for that entry.
- `PATCH /api/v1/transactions/:id/channel`: `{channel:null}` restores saved-rule/automatic resolution; a fixed channel creates an individual override. Optional `scope:"NARRATION"` with phrase/direction saves a matching-narration rule instead.

Rule precedence: individual override → enabled narration rules (longest phrase, direction specificity, newest update, ID tie-break) → built-in detection. Ordinary incoming credits and matched own-account transfers are excluded from narration-rule matching. Rules are evaluated for historical views and future imports without rewriting bank amounts or financial categories.
