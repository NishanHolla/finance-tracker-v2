ALTER TABLE public.transactions ADD COLUMN "source" TEXT NOT NULL DEFAULT 'LEGACY', ADD COLUMN "transferGroup" TEXT;
CREATE INDEX "transactions_source_transferGroup_idx" ON public.transactions("source", "transferGroup");
ALTER TABLE statements.transactions ADD COLUMN account_id INTEGER;
-- Existing entries remain legacy until their bank statements are imported again.
