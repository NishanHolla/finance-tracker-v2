-- AlterTable
ALTER TABLE "financial_accounts" ADD COLUMN     "identityAliases" JSONB,
ADD COLUMN     "ownerName" TEXT;

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "automation" JSONB,
ADD COLUMN     "sourceEvidence" JSONB;

-- AlterTable
ALTER TABLE "statements"."transactions" ADD COLUMN     "sourceEvidence" JSONB;

-- AlterTable
ALTER TABLE "card_statement_lines" ADD COLUMN     "automation" JSONB;

-- CreateTable
CREATE TABLE "reconciliation_decisions" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reconciliation_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_receipt_matches" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "bankTransactionId" INTEGER NOT NULL,
    "cardLineId" INTEGER NOT NULL,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_receipt_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_memories" (
    "userId" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "accountId" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activity_memories_pkey" PRIMARY KEY ("userId","key")
);

-- CreateTable
CREATE TABLE "reconciliation_runs" (
    "userId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "result" JSONB,
    "error" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "reconciliation_decisions_userId_status_idx" ON "reconciliation_decisions"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_decisions_userId_key_key" ON "reconciliation_decisions"("userId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "card_receipt_matches_bankTransactionId_key" ON "card_receipt_matches"("bankTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "card_receipt_matches_cardLineId_key" ON "card_receipt_matches"("cardLineId");

-- CreateIndex
CREATE INDEX "card_receipt_matches_userId_idx" ON "card_receipt_matches"("userId");

-- AddForeignKey
ALTER TABLE "reconciliation_decisions" ADD CONSTRAINT "reconciliation_decisions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_receipt_matches" ADD CONSTRAINT "card_receipt_matches_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_receipt_matches" ADD CONSTRAINT "card_receipt_matches_bankTransactionId_fkey" FOREIGN KEY ("bankTransactionId") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_receipt_matches" ADD CONSTRAINT "card_receipt_matches_cardLineId_fkey" FOREIGN KEY ("cardLineId") REFERENCES "card_statement_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_memories" ADD CONSTRAINT "activity_memories_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_memories" ADD CONSTRAINT "activity_memories_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "financial_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
