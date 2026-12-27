ALTER TABLE "public"."financial_accounts" ADD COLUMN "openingBalance" DECIMAL(14,2) NOT NULL DEFAULT 0;
-- The previous dashboard already treated this stored amount as the opening balance.
-- Keep investment valuations in currentBalance; migrate ledger account baselines unchanged.
UPDATE "public"."financial_accounts" a SET "openingBalance" = COALESCE(a."currentBalance", 0)
FROM "public"."account_products" p WHERE a."productId" = p.id AND p.type NOT IN ('GOLD', 'DEMAT', 'FD');
ALTER TABLE "public"."transactions" ADD COLUMN "importKey" TEXT;
CREATE UNIQUE INDEX "transactions_accountId_importKey_key" ON "public"."transactions"("accountId", "importKey");
