BEGIN;
-- Existing user IDs remain the owners of their accounts and linked records.
ALTER TABLE public.users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'PERSONAL';
INSERT INTO public.users (name, email) SELECT 'Personal', NULL WHERE NOT EXISTS (SELECT 1 FROM public.users);

-- Previously global audit records and quote belong to the first existing workspace.
UPDATE public.audit_profile SET id = (SELECT MIN(id) FROM public.users);
ALTER TABLE public.audit_profile ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.audit_profile DROP CONSTRAINT IF EXISTS audit_profile_user_fkey;
ALTER TABLE public.audit_profile ADD CONSTRAINT audit_profile_user_fkey FOREIGN KEY (id) REFERENCES public.users(id);
ALTER TABLE public.gold_rate DROP CONSTRAINT IF EXISTS gold_rate_singleton;
UPDATE public.gold_rate SET id = (SELECT MIN(id) FROM public.users);
ALTER TABLE public.gold_rate ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.gold_rate ADD CONSTRAINT gold_rate_user_fkey FOREIGN KEY (id) REFERENCES public.users(id);

ALTER TABLE public.audit_jobs ADD COLUMN "userId" INTEGER;
ALTER TABLE public.audit_events ADD COLUMN "userId" INTEGER;
ALTER TABLE public.audit_documents ADD COLUMN "userId" INTEGER;
ALTER TABLE public.audit_answers ADD COLUMN "userId" INTEGER;
ALTER TABLE public.merchants ADD COLUMN "userId" INTEGER;
ALTER TABLE statements.transactions ADD COLUMN "userId" INTEGER;
UPDATE public.audit_jobs SET "userId" = (SELECT MIN(id) FROM public.users);
UPDATE public.audit_events SET "userId" = (SELECT MIN(id) FROM public.users);
UPDATE public.audit_documents SET "userId" = (SELECT MIN(id) FROM public.users);
UPDATE public.audit_answers SET "userId" = (SELECT MIN(id) FROM public.users);
UPDATE public.merchants SET "userId" = (SELECT MIN(id) FROM public.users);
UPDATE statements.transactions s SET "userId" = COALESCE((SELECT a."userId" FROM public.financial_accounts a WHERE a.id = s.account_id), (SELECT MIN(id) FROM public.users));
-- Repair the previous independent owner field using the linked account's owner.
UPDATE public.emis e SET "userId" = a."userId" FROM public.financial_accounts a WHERE a.id=e."accountId";
UPDATE public.goals g SET "userId" = a."userId" FROM public.financial_accounts a WHERE a.id=g."accountId";

ALTER TABLE public.audit_jobs ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE public.audit_jobs ADD CONSTRAINT audit_jobs_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id);
CREATE INDEX "audit_jobs_userId_idx" ON public.audit_jobs("userId");
ALTER TABLE public.audit_events ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE public.audit_events ADD CONSTRAINT audit_events_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id);
CREATE INDEX "audit_events_userId_idx" ON public.audit_events("userId");
ALTER TABLE public.audit_documents ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE public.audit_documents ADD CONSTRAINT audit_documents_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id);
CREATE INDEX "audit_documents_userId_idx" ON public.audit_documents("userId");
ALTER TABLE public.audit_answers ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE public.audit_answers ADD CONSTRAINT audit_answers_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id);
ALTER TABLE public.audit_answers DROP CONSTRAINT audit_answers_pkey;
ALTER TABLE public.audit_answers ADD CONSTRAINT audit_answers_pkey PRIMARY KEY ("userId", key);
CREATE INDEX "audit_answers_userId_idx" ON public.audit_answers("userId");
ALTER TABLE public.merchants ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE public.merchants ADD CONSTRAINT merchants_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id);
DROP INDEX public.merchants_name_key;
CREATE UNIQUE INDEX "merchants_userId_name_key" ON public.merchants("userId", name);
ALTER TABLE statements.transactions ALTER COLUMN "userId" SET NOT NULL;
ALTER TABLE statements.transactions ADD CONSTRAINT statement_transactions_user_fkey FOREIGN KEY ("userId") REFERENCES public.users(id);
CREATE INDEX "transactions_userId_idx" ON statements.transactions("userId");

COMMIT;
