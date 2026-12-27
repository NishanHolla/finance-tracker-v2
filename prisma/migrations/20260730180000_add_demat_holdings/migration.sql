ALTER TYPE "ProductType" ADD VALUE 'DEMAT';

-- CreateTable
CREATE TABLE "public"."holdings" (
    "id" SERIAL NOT NULL,
    "accountId" INTEGER NOT NULL,
    "isin" TEXT NOT NULL,
    "scripName" TEXT NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "freeQty" DECIMAL(18,4),
    "rate" DECIMAL(14,4),
    "valuation" DECIMAL(14,2),
    "asOfDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "holdings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "holdings_accountId_idx" ON "public"."holdings"("accountId");

-- CreateIndex
CREATE INDEX "holdings_isin_idx" ON "public"."holdings"("isin");

-- CreateIndex
CREATE UNIQUE INDEX "holdings_accountId_isin_key" ON "public"."holdings"("accountId", "isin");

-- AddForeignKey
ALTER TABLE "public"."holdings" ADD CONSTRAINT "holdings_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "public"."financial_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
