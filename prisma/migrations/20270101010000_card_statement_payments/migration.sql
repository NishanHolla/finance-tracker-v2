CREATE TABLE public.card_statement_payments (
 id SERIAL PRIMARY KEY,
 "userId" INTEGER NOT NULL REFERENCES public.users(id),
 "statementId" TEXT NOT NULL REFERENCES public.card_statements(id) ON DELETE CASCADE,
 "billTransactionId" INTEGER NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
 "matchEvidence" JSONB,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "card_statement_payments_userId_statementId_idx" ON public.card_statement_payments("userId","statementId");
INSERT INTO public.card_statement_payments ("userId","statementId","billTransactionId")
 SELECT "userId",id,"billTransactionId" FROM public.card_statements WHERE "billTransactionId" IS NOT NULL;
