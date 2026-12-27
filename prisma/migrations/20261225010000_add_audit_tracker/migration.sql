-- CreateTable
CREATE TABLE "audit_profile" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "openingDate" TIMESTAMP(3),
    "openingCash" DECIMAL(14,2),
    "openingInvestments" DECIMAL(14,2),
    "openingPF" DECIMAL(14,2),
    "openingLiabilities" DECIMAL(14,2),
    "reportedCash" DECIMAL(14,2),
    "reportedInvestments" DECIMAL(14,2),
    "reportedPF" DECIMAL(14,2),
    "reportedLiabilities" DECIMAL(14,2),
    "reportedOn" TIMESTAMP(3),
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audit_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_jobs" (
    "id" SERIAL NOT NULL,
    "employer" TEXT NOT NULL,
    "title" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "monthlyGross" DECIMAL(14,2) NOT NULL,
    "monthlyTax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "monthlyEmployeePF" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "monthlyEmployerPF" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "monthlyOtherDeductions" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audit_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_salary_months" (
    "id" SERIAL NOT NULL,
    "jobId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "gross" DECIMAL(14,2) NOT NULL,
    "tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "employeePF" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "employerPF" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "otherDeductions" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,

    CONSTRAINT "audit_salary_months_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "label" TEXT NOT NULL,
    "notes" TEXT,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_documents" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "storedName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT,
    "jobId" INTEGER,
    "month" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_answers" (
    "key" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audit_answers_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "audit_transaction_labels" (
    "transactionId" INTEGER NOT NULL,
    "category" TEXT NOT NULL,

    CONSTRAINT "audit_transaction_labels_pkey" PRIMARY KEY ("transactionId")
);

-- CreateIndex
CREATE UNIQUE INDEX "audit_salary_months_jobId_month_key" ON "audit_salary_months"("jobId", "month");

-- CreateIndex
CREATE INDEX "audit_events_date_idx" ON "audit_events"("date");

-- AddForeignKey
ALTER TABLE "audit_salary_months" ADD CONSTRAINT "audit_salary_months_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "audit_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_documents" ADD CONSTRAINT "audit_documents_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "audit_jobs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_transaction_labels" ADD CONSTRAINT "audit_transaction_labels_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

