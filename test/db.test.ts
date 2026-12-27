import { describe, it, expect } from 'vitest';
import { prisma } from '../app/lib/prisma';

describe('prisma connection', () => {
  it('can query counts for main tables', async () => {
    const userCount = await prisma.user.count();
    const bankCount = await prisma.bank.count();
    const productCount = await prisma.accountProduct.count();

    expect(userCount).toBeGreaterThanOrEqual(0);
    expect(bankCount).toBeGreaterThanOrEqual(0);
    expect(productCount).toBeGreaterThanOrEqual(0);
  });
});
