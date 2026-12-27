export type TxnDirection = "DEBIT" | "CREDIT";

export interface CreateTransactionInput {
  txnDate: Date;
  amount: number;
  merchant: string;
  direction: TxnDirection;
  notes?: string | null;
  instrumentId: number;
  modeId: number;
  appId?: number | null;
}

export const transactionRepository = {
  async create(data: CreateTransactionInput) {
    throw new Error("transactionRepository.create is not implemented in this build.");
  },
};

