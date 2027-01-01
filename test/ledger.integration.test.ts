import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { accountBalanceMap } from '../lib/services/account-balances';
import { recordMovement } from '../lib/services/ledger-movements';
import { stageStatement } from '../lib/services/statement-staging';
import { linkBankTransfer } from '../lib/services/bank-transfers';
import { importStatement } from '../lib/services/statement-import';
import { importHoldings } from '../lib/services/holdings-import';

// All fixtures use a dedicated temporary owner and are removed after the suite.
describe('ledger and import regressions', () => {
  let userId: number, bankId: number;
  const products: Record<string, number> = {};
  const accountIds: number[] = [];
  beforeAll(async () => {
    const marker = randomUUID();
    userId = (await prisma.user.create({ data: { email: `ledger-test-${marker}@example.invalid` } })).id;
    bankId = (await prisma.bank.create({ data: { name: `Ledger test ${marker}` } })).id;
    for (const type of ['SAVINGS', 'CREDIT_CARD', 'DEMAT', 'LOAN'] as const) products[type] = (await prisma.accountProduct.create({ data: { bankId, name: type, type } })).id;
  }, 30000);
  afterAll(async () => {
    if (accountIds.length) {
      await prisma.transaction.deleteMany({ where: { accountId: { in: accountIds } } });
      await prisma.statementTransaction.deleteMany({ where: { accountId: { in: accountIds } } });
      await prisma.holding.deleteMany({ where: { accountId: { in: accountIds } } });
      await prisma.emi.deleteMany({ where: { accountId: { in: accountIds } } });
      await prisma.financialAccount.deleteMany({ where: { id: { in: accountIds } } });
    }
    if (bankId) { await prisma.accountProduct.deleteMany({ where: { bankId } }); await prisma.bank.delete({ where: { id: bankId } }); }
    if (userId) await prisma.user.delete({ where: { id: userId } });
  }, 30000);
  async function account(type = 'SAVINGS', openingBalance = '0', creditLimit?: string) {
    const a = await prisma.financialAccount.create({ data: { userId, productId: products[type], openingBalance, creditLimit } });
    accountIds.push(a.id); return a;
  }
  async function balance(id: number) {
    const a = await prisma.financialAccount.findUniqueOrThrow({ where: { id }, include: { product: true, emis: true } });
    return (await accountBalanceMap(prisma, [a], null)).get(id)!;
  }
  it('aggregates more than 100 transactions and ignores non-posted entries', async () => {
    const a = await account('SAVINGS', '1000');
    const base = { source: 'BANK_STATEMENT', accountId: a.id, timestamp: new Date(), direction: 'DEBIT' as const, amount: '1' };
    await prisma.transaction.createMany({ data: [
      ...Array.from({ length: 151 }, () => ({ ...base, status: 'POSTED' as const })),
      { ...base, direction: 'CREDIT', amount: '10', status: 'POSTED' },
      ...(['PENDING', 'FAILED', 'REVERSED'] as const).map(status => ({ ...base, status, amount: '999' })),
    ] });
    expect((await balance(a.id)).balance).toBe(859);
  }, 15000);
  it('includes card purchases, repayments, opening outstanding and EMI blocks in available credit', async () => {
    const a = await account('CREDIT_CARD', '1000', '20000');
    await prisma.transaction.createMany({ data: [
      { accountId: a.id, timestamp: new Date(), amount: '5000', direction: 'DEBIT' },
      { accountId: a.id, timestamp: new Date(), amount: '2000', direction: 'CREDIT' },
    ] });
    await prisma.emi.create({ data: { userId, accountId: a.id, name: 'Test schedule', principal: '6000', emiAmount: '1000', totalMonths: 6, paymentsMade: 2, startDate: new Date() } });
    expect(await balance(a.id)).toMatchObject({ balance: 4000, emiBlocked: 4000, available: 12000 });
  }, 15000);
  it('rejects manual synthetic movements', async () => {
    await expect(recordMovement(prisma, {}, 'transfer')).rejects.toThrow('disabled');
    await expect(recordMovement(prisma, {}, 'repayment')).rejects.toThrow('disabled');
  });
  it('imports only saved bank rows, deduplicates concurrently, and keeps legacy outside verified balances', async () => {
    const a = await account(), b = await account(), card = await account('CREDIT_CARD');
    await stageStatement(prisma, { accountId:a.id, rows:[{date:'2026-12-01',description:'Test purchase',debit:'42',credit:'',balance:'100'}] });
    const row = await prisma.statementTransaction.findFirstOrThrow({where:{accountId:a.id}});
    const body = {target_account_id:a.id,deferReconciliation:true,transactions:[{statement_id:row.id,amount:999999},{statement_id:row.id}]};
    const results = await Promise.all([importStatement(prisma,body),importStatement(prisma,body)]);
    expect(results.reduce((sum,r)=>sum+r.count,0)).toBe(1);
    expect((await importStatement(prisma,body)).count).toBe(0);
    expect((await balance(a.id)).balance).toBe(-42);
    await prisma.transaction.create({data:{accountId:a.id,timestamp:new Date(),direction:'DEBIT',amount:'200',notes:'Legacy'}});
    expect((await balance(a.id)).balance).toBe(-42);
    await expect(importStatement(prisma,{...body,target_account_id:b.id})).rejects.toThrow('staged for this bank');
    await expect(importStatement(prisma,{...body,target_account_id:card.id})).rejects.toThrow('open bank');
    await expect(importStatement(prisma,{target_account_id:a.id,transactions:[{amount:1}]})).rejects.toThrow();
  },30000);
  it('matches imported bank legs atomically and rejects conflicting or cross-owner matches', async () => {
    const a=await account(), b=await account();
    await stageStatement(prisma,{accountId:a.id,rows:[{date:'2026-12-01',description:'UPI/123456789012/own transfer',debit:'75',credit:'',balance:'0'}]});
    await stageStatement(prisma,{accountId:b.id,rows:[{date:'2026-12-01',description:'UPI/123456789012/received',debit:'',credit:'75',balance:'75'}]});
    const staged=await prisma.statementTransaction.findMany({where:{accountId:{in:[a.id,b.id]}}});
    for(const accountId of [a.id,b.id]) await importStatement(prisma,{target_account_id:accountId,deferReconciliation:accountId===a.id,transactions:staged.filter(r=>r.accountId===accountId).map(r=>({statement_id:r.id}))});
    const legs=await prisma.transaction.findMany({where:{accountId:{in:[a.id,b.id]},source:'BANK_STATEMENT'}});
    expect(legs).toHaveLength(2);expect(legs[0].transferGroup).toBeTruthy();expect(legs[0].transferGroup).toBe(legs[1].transferGroup);
    expect((await balance(a.id)).balance+(await balance(b.id)).balance).toBe(0);
    await expect(prisma.$transaction(tx=>linkBankTransfer(tx,legs.find(r=>r.direction==='DEBIT')!.id,legs.find(r=>r.direction==='CREDIT')!.id))).rejects.toThrow('unmatched');
    expect(await prisma.transaction.count({where:{accountId:{in:[a.id,b.id]}}})).toBe(2);
  },30000);
  it('replaces complete holdings, preserves partial updates and rejects invalid or stale batches', async () => {
    const a = await account('DEMAT');
    const row = (isin: string, valuation: string, as_of_date = '01-12-2026') => ({ isin, scrip_name: isin, quantity: '2', valuation, as_of_date });
    await importHoldings(prisma, { accountId: a.id, holdings: [row('TEST-A', '100'), row('TEST-B', '200')] });
    const replacement = await importHoldings(prisma, { accountId: a.id, mode: 'replace', holdings: [row('TEST-A', '120', '02-12-2026')] });
    expect(replacement).toMatchObject({ count: 1, removed: 1, totalValuation: 120 });
    await importHoldings(prisma, { accountId: a.id, mode: 'merge', holdings: [row('TEST-C', '300', '02-12-2026')] });
    expect(await prisma.holding.count({ where: { accountId: a.id } })).toBe(2);
    await expect(importHoldings(prisma, { accountId: a.id, mode: 'replace', holdings: [row('TEST-A', '-1')] })).rejects.toThrow();
    await expect(importHoldings(prisma, { accountId: a.id, mode: 'replace', holdings: [row('TEST-A', '1')] })).rejects.toThrow('older');
    expect((await prisma.financialAccount.findUniqueOrThrow({ where: { id: a.id } })).currentBalance?.toString()).toBe('420');
    expect((await importHoldings(prisma, { accountId: a.id, mode: 'replace', holdings: [] })).totalValuation).toBe(0);
  }, 30000);
  it('rolls back holdings removals if refreshing the cached valuation fails', async () => {
    const a = await account('DEMAT');
    const rows = [{ isin: 'TEST-A', scrip_name: 'Test', quantity: '1', valuation: '100' }];
    await importHoldings(prisma, { accountId: a.id, holdings: rows });
    const failingDb = { $transaction: (fn: any, opts: any) => prisma.$transaction(async tx => fn({
      $queryRaw: tx.$queryRaw.bind(tx), holding: tx.holding,
      financialAccount: { findUnique: tx.financialAccount.findUnique.bind(tx.financialAccount), update: () => { throw new Error('Injected valuation failure'); } },
    }), opts) };
    await expect(importHoldings(failingDb, { accountId: a.id, mode: 'replace', holdings: [] })).rejects.toThrow('Injected');
    expect(await prisma.holding.count({ where: { accountId: a.id } })).toBe(1);
    expect((await prisma.financialAccount.findUniqueOrThrow({ where: { id: a.id } })).currentBalance?.toString()).toBe('100');
  }, 15000);
});
