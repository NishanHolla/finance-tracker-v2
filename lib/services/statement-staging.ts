import { Prisma } from '@prisma/client';
import { accountId, InputError } from './ledger-movements';
import { importStatement } from './statement-import';
import { normalizeStatementDate } from '../parsers/statement';
import {afterImportReconciliation} from './reconciliation';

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
    const evidence=row.sourceEvidence;
    if(evidence&&(typeof evidence!=='object'||Array.isArray(evidence)||JSON.stringify(evidence).length>8000))throw new InputError('Invalid bank source evidence.');
    return { txnDate: normalizeStatementDate(row.date), description: row.description.trim(), debit, credit, balance: amount(row.balance, true), tag: typeof row.tag === 'string' ? row.tag.slice(0,200) : null,...(evidence?{sourceEvidence:evidence}:{}) };
  });
  let owner=0;
  const imported=await db.$transaction(async (tx: any) => {
    const accounts = await tx.financialAccount.findMany({ where: { isActive: true, product: { type: { in: ['SAVINGS','CURRENT','DEBIT_CARD'] } }, ...(targetId ? { id: targetId } : { OR: [{ nickname: suppliedName }, { product: { name: suppliedName } }] }) }, include: { product: true } });
    if (accounts.length !== 1) throw new InputError(accounts.length ? 'This account name is ambiguous. Select the account again.' : 'The selected bank account was not found.', 400);
    const account = accounts[0];
    owner=account.userId;
    await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE "userId" = ${account.userId} ORDER BY id FOR UPDATE`;
    const accountName = account.nickname || account.product.name;
    const sourceStatementId=body.sourceStatementId||null;
    if(sourceStatementId){const source=await tx.uploadedStatement.findUnique({where:{id:sourceStatementId}});if(!source||source.status!=='READY'||source.kind!=='BANK'||(source.accountId&&source.accountId!==account.id))throw new InputError('Select the original statement for this bank account.',400);}
    // Staging preserves reviewed source rows. Final ledger import enforces per-account deduplication.
    const saved = await tx.statementTransaction.createManyAndReturn({ data: rows.map((row: any) => ({ ...row, userId: account.userId, accountName, accountId: account.id, sourceStatementId })), select: { id: true } });
    if (body.importNow) {
      const result = await importStatement({ $transaction: async (run: any) => run(tx) }, { target_account_id: account.id, transactions: saved.map((row: any) => ({ statement_id: row.id })) });
      return { ...result, message: `Imported ${result.count} rows; skipped ${result.skipped} duplicates. Matched ${result.matchedTransfers} own-account transfers.` };
    }
    return { message: `Saved ${rows.length} reviewed statement rows.`, count: rows.length };

  }, { timeout: 30000 });
  if(body.importNow&&db.reconciliationRun){
   if(body.deferReconciliation)await db.reconciliationRun.upsert({where:{userId:owner},create:{userId:owner,status:'PENDING'},update:{status:'PENDING'}}).catch(()=>{});
   else return {...imported,automation:await afterImportReconciliation(db,owner)};
  }
  return imported;
}
