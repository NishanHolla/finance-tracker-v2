import { instrumentRepository } from "../repositories/instrument.repo";
import { transactionRepository } from "../repositories/transaction.repo";
import { resolveAppId, resolveModeId } from "../utils/resolveIds";
import { badRequest } from "../utils/errors";
import { createTransactionSchema } from "../validators/transaction.schema";

export const transactionService = {
  async create(raw: unknown) {
    const dto = createTransactionSchema.parse(raw);

    const instrument = await instrumentRepository.findByDisplayName(
      dto.instrumentDisplayName,
    );
    if (!instrument) {
      throw badRequest(
        `Unknown instrument: ${dto.instrumentDisplayName}. Create it first.`,
      );
    }

    const modeId = await resolveModeId(dto.modeName);
    const appId = await resolveAppId(dto.appName);

    const created = await transactionRepository.create({
      txnDate: new Date(dto.txnDate),
      amount: dto.amount,
      merchant: dto.merchant,
      direction: dto.direction,
      notes: dto.notes,
      instrumentId: instrument.instrument_id,
      modeId,
      appId,
    });

    return created;
  },
};

