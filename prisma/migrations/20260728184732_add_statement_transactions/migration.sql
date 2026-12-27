-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "statements";

-- CreateTable
CREATE TABLE "statements"."transactions" (
    "id" SERIAL NOT NULL,
    "txn_date" TEXT,
    "description" TEXT,
    "debit" DECIMAL,
    "credit" DECIMAL,
    "balance" DECIMAL,
    "account_name" TEXT,
    "tag" TEXT,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);
