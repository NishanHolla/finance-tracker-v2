import { z } from "zod";

export const directionEnum = z.enum(["DEBIT", "CREDIT"]);

export const createTransactionSchema = z.object({
  txnDate: z.string().datetime(),
  amount: z.number().positive(),
  merchant: z.string().min(1),
  direction: directionEnum,
  notes: z.string().optional(),
  instrumentDisplayName: z.string().min(1),
  modeName: z.string().min(1),
  appName: z.string().optional(),
});

export type CreateTransactionDto = z.infer<typeof createTransactionSchema>;

