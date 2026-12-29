CREATE TABLE public.narration_channel_rules (
 id SERIAL PRIMARY KEY, "userId" INTEGER NOT NULL REFERENCES public.users(id), channel TEXT NOT NULL CHECK(channel IN ('UPI','DEBIT_CARD','CREDIT_CARD_BILL','BANK_TRANSFER','CASH','UNMARKED')),
 phrase TEXT NOT NULL, "normalizedPhrase" TEXT NOT NULL, direction TEXT NOT NULL DEFAULT 'DEBIT' CHECK(direction IN ('DEBIT','CREDIT','BOTH')),
 enabled BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("userId","normalizedPhrase",direction)
);
CREATE INDEX narration_channel_rules_owner_enabled_idx ON public.narration_channel_rules("userId",enabled);
ALTER TABLE public.narration_channel_rules ENABLE ROW LEVEL SECURITY;
