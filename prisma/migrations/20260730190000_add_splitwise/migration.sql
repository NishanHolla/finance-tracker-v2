-- CreateEnum
CREATE TYPE "SplitwiseDirection" AS ENUM ('I_OWE', 'THEY_OWE');

-- CreateTable
CREATE TABLE "public"."splitwise_entries" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "personName" TEXT NOT NULL,
    "direction" "SplitwiseDirection" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "notes" TEXT,
    "entryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "splitwise_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "splitwise_entries_userId_idx" ON "public"."splitwise_entries"("userId");

-- CreateIndex
CREATE INDEX "splitwise_entries_direction_idx" ON "public"."splitwise_entries"("direction");

-- AddForeignKey
ALTER TABLE "public"."splitwise_entries" ADD CONSTRAINT "splitwise_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
