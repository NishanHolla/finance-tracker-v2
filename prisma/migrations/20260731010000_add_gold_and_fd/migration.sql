-- AlterEnum
ALTER TYPE "ProductType" ADD VALUE 'GOLD';
ALTER TYPE "ProductType" ADD VALUE 'FD';

-- AlterTable
ALTER TABLE "public"."financial_accounts" ADD COLUMN "grams" DECIMAL(12,4);
ALTER TABLE "public"."financial_accounts" ADD COLUMN "maturityDate" TIMESTAMP(3);
