import { instrumentRepository } from "../repositories/instrument.repo";
import {
  CreateInstrumentDto,
  createInstrumentSchema,
} from "../validators/instrument.schema";

export const instrumentService = {
  async create(raw: unknown) {
    const dto: CreateInstrumentDto = createInstrumentSchema.parse(raw);

    const created = await instrumentRepository.create({
      bank: dto.bank,
      instrumentType: dto.instrumentType,
      productName: dto.productName,
      network: dto.network,
      displayName: dto.displayName,
      notes: dto.notes,
    });

    return created;
  },

  async listActive() {
    return instrumentRepository.findAllActive();
  },
};

