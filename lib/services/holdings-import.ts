import { Prisma } from '@prisma/client';
import { accountId, InputError } from './ledger-movements';

function decimal(value: any, field: string, optional = false): Prisma.Decimal | null {
  if (optional && (value == null || value === '')) return null;
  if (!['number', 'string'].includes(typeof value) || !/^\d{1,12}(\.\d{1,4})?$/.test(String(value))) throw new InputError(`Invalid ${field}. Use a non-negative decimal.`);
  return new Prisma.Decimal(value);
}
function date(value: unknown): Date | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') throw new InputError('Invalid holdings date.');
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value.trim());
  const parsed = new Date(match ? `${match[3]}-${match[2]}-${match[1]}T00:00:00Z` : value);
  if (Number.isNaN(parsed.getTime())) throw new InputError('Invalid holdings date.');
  return parsed;
}

export async function importHoldings(db: any, body: any) {
  const id = accountId(body.accountId ?? body.target_account_id);
  const mode = body.mode ?? 'merge';
  if (!['merge', 'replace'].includes(mode)) throw new InputError('Choose merge or replace import mode.');
  if (!Array.isArray(body.holdings) || (mode === 'merge' && !body.holdings.length)) throw new InputError('Holdings must be a list.');
  // Validate the complete batch before removing or writing any positions.
  const seen = new Set<string>();
  const rows = body.holdings.map((row: any) => {
    const isin = String(row.isin ?? '').trim().toUpperCase(), scripName = String(row.scrip_name ?? row.scripName ?? '').trim();
    if (!isin || !scripName || seen.has(isin)) throw new InputError('Every holding needs a name and a unique ISIN within the import.');
    seen.add(isin);
    const quantity = decimal(row.quantity, 'quantity')!;
    const freeQty = decimal(row.free_qty ?? row.freeQty, 'free quantity', true);
    const rate = decimal(row.rate, 'rate', true);
    const valuation = decimal(row.valuation, 'valuation', true) ?? (rate ? rate.times(quantity).toDecimalPlaces(2) : null);
    if (freeQty?.gt(quantity)) throw new InputError('Free quantity cannot exceed total quantity.');
    return { accountId: id, isin, scripName, quantity, freeQty, rate, valuation, asOfDate: date(row.as_of_date ?? row.asOfDate) };
  });
  return db.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE id = ${id} FOR UPDATE`;
    const account = await tx.financialAccount.findUnique({ where: { id }, include: { product: true } });
    if (!account) throw new InputError('Account not found.', 404);
    if (account.product.type !== 'DEMAT') throw new InputError('Holdings require a demat account.');
    // Never let an older statement overwrite more recent positions.
    const dates = rows.map((r: any) => r.asOfDate).filter(Boolean) as Date[];
    if (mode === 'replace' && dates.length && dates.some(d => d.getTime() !== dates[0].getTime())) throw new InputError('A full statement must have one valuation date.');
    if (mode === 'replace' && dates.length) {
      const latest = await tx.holding.aggregate({ where: { accountId: id }, _max: { asOfDate: true } });
      if (latest._max.asOfDate && dates[0] < latest._max.asOfDate) throw new InputError('This statement is older than the saved holdings.');
    }
    let removed = 0;
    if (mode === 'replace') {
      const result = await tx.holding.deleteMany({ where: { accountId: id, isin: { notIn: rows.map((r: any) => r.isin) } } });
      removed = result.count;
    }
    for (const row of rows) await tx.holding.upsert({ where: { accountId_isin: { accountId: id, isin: row.isin } }, create: row, update: row });
    const totals = await tx.holding.aggregate({ where: { accountId: id }, _sum: { valuation: true } });
    const sum = totals._sum.valuation ?? new Prisma.Decimal(0);
    await tx.financialAccount.update({ where: { id }, data: { currentBalance: sum } });
    return { success: true, count: rows.length, removed, totalValuation: Number(sum), mode };
  }, { timeout: 30000 });
}
