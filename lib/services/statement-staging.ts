import { Prisma } from '@prisma/client';
import { accountId, InputError } from './ledger-movements';
import { normalizeStatementDate } from '../parsers/statement';

function amount(value: unknown, signed = false): Prisma.Decimal | null {
  if (value == null || String(value).trim() === '') return null;
  const text = String(value).replace(/,/g, '').trim();
  if (!(signed ? /^-?\d{1,12}(\.\d{1,2})?$/ : /^\d{1,12}(\.\d{1,2})?$/).test(text)) throw new InputError('Amounts must be valid numbers with up to two decimal places.');
  return new Prisma.Decimal(text);
}
export async function stageStatement(db: any, body: any) {
  if (!Array.isArray(body?.rows) || !body.rows.length || body.rows.length > 5000) throw new InputError('Provide between 1 and 5,000 reviewed statement rows.');
  const targetId = body.accountId ? accountId(body.accountId) : null;
  const suppliedName = typeof body.accountName === 'string' ? body.accountName.trim() : '';
  if (!targetId && !suppliedName) throw new InputError('Select an existing bank account.');
  const rows = body.rows.map((row: any) => {
    if (typeof row?.date !== 'string' || typeof row.description !== 'string' || row.description.length > 4000) throw new InputError('Each row needs a date and a description.');
    const debit = amount(row.debit), credit = amount(row.credit);
    const hasDebit = Boolean(debit?.gt(0)), hasCredit = Boolean(credit?.gt(0));
    if (hasDebit === hasCredit) throw new InputError('Each row must contain exactly one positive debit or credit. Review unclear rows first.');
    return { txnDate: normalizeStatementDate(row.date), description: row.description.trim(), debit, credit, balance: amount(row.balance, true), tag: typeof row.tag === 'string' ? row.tag.slice(0,200) : null };
  });
  return db.$transaction(async (tx: any) => {
    const accounts = await tx.financialAccount.findMany({ where: { isActive: true, product: { type: { in: ['SAVINGS','CURRENT','DEBIT_CARD'] } }, ...(targetId ? { id: targetId } : { OR: [{ nickname: suppliedName }, { product: { name: suppliedName } }] }) }, include: { product: true } });
    if (accounts.length !== 1) throw new InputError(accounts.length ? 'This account name is ambiguous. Select the account again.' : 'The selected bank account was not found.', 400);
    const account = accounts[0];
    await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE id = ${account.id} FOR UPDATE`;
    const accountName = account.nickname || account.product.name;
    // Staging preserves reviewed source rows. Final ledger import enforces per-account deduplication.
    await tx.statementTransaction.createMany({ data: rows.map((row: any) => ({ ...row, accountName, accountId: account.id })) });
    return { message: `Staged ${rows.length} transaction(s) in statements.transactions.`, count: rows.length };

  }, { timeout: 30000 });
}
