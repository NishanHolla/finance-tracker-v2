# Performance

Narration previews use read-only queries. They do not start a write transaction or take the workspace lock. The catalogue and the bank/card projection are each fetched once, in parallel; previews reuse that projection for both the selected group and workspace-wide matches. Joined projections avoid the separate round trips required by nested relation loading. Every raw query includes explicit workspace ownership predicates and parameterized values.

Rule and group changes still take the workspace write lock and validate current classifications before writing. Nested rule saves reuse that transaction and lock. Bank group assignments insert eligible selections in one statement instead of checking ownership once per entry; existing selections are preserved. The catalogue skips redundant initialization queries when the fixed categories are already present.

The review dialog advances through loaded groups locally when skipping. It reloads after mutations and when the loaded page is exhausted. The rule editor sends one refresh event after saving rather than fetching its overview twice. These changes add no persistent browser or server cache of financial data.

Accounts, transaction lists and Insights issue independent database reads concurrently. Card bill enrichment sorts narration rules once per statement rather than once per card line. Tag/rule usage counts use a single counting pass. Database connections stay idle for up to 60 seconds to avoid repeated reconnects between nearby actions; the connection limit is unchanged.

## Verification

The performance tests enforce a two-query read path for narration previews and ensure previews do not start write transactions. Integration tests cover workspace isolation, individual overrides, protected transfers, group assignment, and future bank/card rule matches. Existing Insights tests check that calculation results are preserved.

```sh
npm test -- test/narration_performance.test.ts test/narration_review.integration.test.ts test/card_statements.integration.test.ts test/workspaces.integration.test.ts test/tag_rules.test.ts test/spending_channels.test.ts test/insights.test.ts test/card_statement_breakdown.test.ts --testTimeout=90000 --maxWorkers=1 --minWorkers=1
npm run typecheck
```

API timings depend on database distance, connection warm-up, workspace size and development compilation. Compare warmed requests using the same workspace and input. Benchmark saves with synthetic data inside a rolled-back transaction rather than changing real classifications. A preview is advisory; the save validates the current group again under the workspace lock.
