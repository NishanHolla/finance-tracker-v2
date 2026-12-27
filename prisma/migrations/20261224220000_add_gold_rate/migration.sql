CREATE TABLE "public"."gold_rate" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "perGram" DECIMAL(10,2) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "gold_rate_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "gold_rate_singleton" CHECK ("id" = 1),
    CONSTRAINT "gold_rate_positive" CHECK ("perGram" > 0)
);
