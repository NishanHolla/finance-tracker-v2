import { describe, it, expect } from 'vitest';
import { calculateTxnId } from '../lib/utils/transaction-id';

describe('calculateTxnId', () => {
  it('generates consistent calculated ID for identical transaction details', () => {
    const id1 = calculateTxnId({
      date: '2026-03-01',
      direction: 'DEBIT',
      amount: 500,
      description: 'Zomato Order #123',
    });

    const id2 = calculateTxnId({
      date: '2026-03-01T00:00:00.000Z',
      direction: 'debit',
      amount: '500.00',
      description: 'zomato order #123',
    });

    expect(id1).toBe(id2);
    expect(id1).toMatch(/^txid_[a-f0-9]{16}$/);
  });

  it('generates different calculated IDs for different amounts or dates', () => {
    const id1 = calculateTxnId({
      date: '2026-03-01',
      direction: 'DEBIT',
      amount: 500,
      description: 'Coffee Shop',
    });

    const id2 = calculateTxnId({
      date: '2026-03-01',
      direction: 'DEBIT',
      amount: 600,
      description: 'Coffee Shop',
    });

    const id3 = calculateTxnId({
      date: '2026-03-02',
      direction: 'DEBIT',
      amount: 500,
      description: 'Coffee Shop',
    });

    expect(id1).not.toBe(id2);
    expect(id1).not.toBe(id3);
  });
});
