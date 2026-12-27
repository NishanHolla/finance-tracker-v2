import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { goldValue, validGoldRate } from '../lib/utils/gold-valuation';

describe('manual gold rates', () => {
  it('accepts positive rates with at most two decimal places', () => {
    for (const input of ['1', '9500.50', '99999999.99']) expect(validGoldRate(input)).toBe(true);
    for (const input of ['', '0', '-1', '1.234', 'Infinity', '1e4', '100000000', null, 100]) expect(validGoldRate(input)).toBe(false);
  });
  it('uses decimal arithmetic to value fractional grams and round to paise', () => {
    expect(goldValue(new Prisma.Decimal('10.125'), new Prisma.Decimal('9500.55'))).toBe(96193.07);
    expect(goldValue(new Prisma.Decimal('0'), new Prisma.Decimal('9500'))).toBe(0);
  });
  it('retains the manual fallback when the weight or rate is missing', () => {
    expect(goldValue(null, new Prisma.Decimal('9500'))).toBeNull();
    expect(goldValue(new Prisma.Decimal('10'), null)).toBeNull();
  });
});
