import { z } from "zod";

export const instrumentTypeEnum = z.enum(["CREDIT_CARD", "BANK_ACCOUNT", "WALLET", "LOAN", "DEMAT"]);

export const createInstrumentSchema = z.object({
  bank: z.string().min(1),
  instrumentType: instrumentTypeEnum,
  productName: z.string().min(1),
  network: z.string().optional(),
  displayName: z.string().min(1),
  notes: z.string().optional(),
});

export type CreateInstrumentDto = z.infer<typeof createInstrumentSchema>;

