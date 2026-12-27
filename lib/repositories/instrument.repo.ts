export type InstrumentType = "CREDIT_CARD" | "BANK_ACCOUNT" | "WALLET" | "LOAN" | "DEMAT";

export interface CreateInstrumentInput {
  bank: string;
  instrumentType: InstrumentType;
  productName: string;
  network?: string | null;
  displayName: string;
  notes?: string | null;
}

// Minimal shape used by services that depend on instrumentRepository.
// This is a stubbed representation and does not correspond to a real Prisma model.
export interface InstrumentRecord {
  instrument_id: number;
  display_name: string;
}

export const instrumentRepository = {
  async create(data: CreateInstrumentInput) {
    throw new Error("instrumentRepository.create is not implemented in this build.");
  },

  async findByDisplayName(displayName: string): Promise<InstrumentRecord | null> {
    return null;
  },

  async findAllActive(): Promise<InstrumentRecord[]> {
    return [];
  },
};

