CREATE TABLE public.payment_instruments (
 id SERIAL PRIMARY KEY, "userId" INTEGER NOT NULL REFERENCES public.users(id), "accountId" INTEGER NOT NULL REFERENCES public.financial_accounts(id),
 name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('DEBIT_CARD','CREDIT_CARD')), "lastFour" TEXT CHECK("lastFour" IS NULL OR "lastFour" ~ '^[0-9]{4}$'), network TEXT,
 benefits TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', "isActive" BOOLEAN NOT NULL DEFAULT true,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX payment_instruments_owner_account_idx ON public.payment_instruments("userId","accountId");
ALTER TABLE public.payment_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ADD COLUMN "paymentInstrumentId" INTEGER REFERENCES public.payment_instruments(id) ON DELETE SET NULL;
CREATE INDEX transactions_payment_instrument_idx ON public.transactions("paymentInstrumentId");
