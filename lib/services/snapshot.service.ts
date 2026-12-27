import { snapshotRepository } from "../repositories/snapshot.repo";

export const snapshotService = {
  async listLatest() {
    const [cards, accounts] = await Promise.all([
      snapshotRepository.getLatestCreditCardSnapshots(),
      snapshotRepository.getLatestAccountSnapshots(),
    ]);

    return { cards, accounts };
  },
};

