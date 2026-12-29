ALTER TABLE public.transactions ADD COLUMN "paymentChannelOverride" TEXT;
ALTER TABLE public.transactions ADD CONSTRAINT transaction_payment_channel_check CHECK ("paymentChannelOverride" IS NULL OR "paymentChannelOverride" IN ('UPI','DEBIT_CARD','CREDIT_CARD_BILL','BANK_TRANSFER','CASH','UNMARKED'));
