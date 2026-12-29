BEGIN;
CREATE TABLE public.uploaded_statements (
 id TEXT PRIMARY KEY,
 "userId" INTEGER NOT NULL,
 "accountId" INTEGER,
 name TEXT NOT NULL,
 "originalFilename" TEXT NOT NULL,
 kind TEXT NOT NULL,
 bucket TEXT NOT NULL,
 "objectKey" TEXT NOT NULL,
 "storageOrigin" TEXT NOT NULL,
 "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
 size INTEGER NOT NULL,
 sha256 TEXT NOT NULL,
 "dedupeKey" TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING',
 "periodStart" TIMESTAMP(3),
 "periodEnd" TIMESTAMP(3),
 "lastError" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT uploaded_statement_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT uploaded_statement_account_fkey FOREIGN KEY ("accountId") REFERENCES public.financial_accounts(id) ON DELETE SET NULL ON UPDATE CASCADE,
 CONSTRAINT uploaded_statement_kind_check CHECK (kind IN ('BANK','HOLDINGS')),
 CONSTRAINT uploaded_statement_status_check CHECK (status IN ('PENDING','READY','FAILED')),
 CONSTRAINT uploaded_statement_size_check CHECK (size > 0 AND size <= 10485760),
 CONSTRAINT uploaded_statement_period_check CHECK ("periodStart" IS NULL OR "periodEnd" IS NULL OR "periodStart" <= "periodEnd")
);
CREATE UNIQUE INDEX "uploaded_statements_objectKey_key" ON public.uploaded_statements("objectKey");
CREATE UNIQUE INDEX "uploaded_statements_dedupeKey_key" ON public.uploaded_statements("dedupeKey");
CREATE INDEX "uploaded_statements_userId_createdAt_idx" ON public.uploaded_statements("userId", "createdAt");
CREATE INDEX "uploaded_statements_accountId_idx" ON public.uploaded_statements("accountId");
CREATE INDEX "uploaded_statements_userId_sha256_idx" ON public.uploaded_statements("userId", sha256);
ALTER TABLE statements.transactions ADD COLUMN "sourceStatementId" TEXT;
ALTER TABLE statements.transactions ADD CONSTRAINT statement_row_source_fkey FOREIGN KEY ("sourceStatementId") REFERENCES public.uploaded_statements(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "transactions_sourceStatementId_idx" ON statements.transactions("sourceStatementId");
ALTER TABLE public.transactions ADD COLUMN "sourceStatementId" TEXT;
ALTER TABLE public.transactions ADD CONSTRAINT transaction_source_statement_fkey FOREIGN KEY ("sourceStatementId") REFERENCES public.uploaded_statements(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "transactions_sourceStatementId_idx" ON public.transactions("sourceStatementId");
-- Metadata is accessed through the local server, never through anonymous Data API clients.
ALTER TABLE public.uploaded_statements ENABLE ROW LEVEL SECURITY;
COMMIT;
