-- CreateTable
CREATE TABLE "card_statements" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "accountId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "billTransactionId" INTEGER,
    "sourceStatementId" TEXT,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_statements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_statement_lines" (
    "id" SERIAL NOT NULL,
    "statementId" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "direction" "TransactionDirection" NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "tagId" INTEGER,
    "hasTagOverride" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "card_statement_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "card_statements_dedupeKey_key" ON "card_statements"("dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "card_statements_billTransactionId_key" ON "card_statements"("billTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "card_statements_sourceStatementId_key" ON "card_statements"("sourceStatementId");

-- CreateIndex
CREATE INDEX "card_statements_userId_accountId_idx" ON "card_statements"("userId", "accountId");

-- CreateIndex
CREATE INDEX "card_statement_lines_tagId_idx" ON "card_statement_lines"("tagId");

-- CreateIndex
CREATE INDEX "card_statement_lines_fingerprint_idx" ON "card_statement_lines"("fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "card_statement_lines_statementId_fingerprint_key" ON "card_statement_lines"("statementId", "fingerprint");

-- AddForeignKey
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_billTransactionId_fkey" FOREIGN KEY ("billTransactionId") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_sourceStatementId_fkey" FOREIGN KEY ("sourceStatementId") REFERENCES "uploaded_statements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_statement_lines" ADD CONSTRAINT "card_statement_lines_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "card_statements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_statement_lines" ADD CONSTRAINT "card_statement_lines_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;
