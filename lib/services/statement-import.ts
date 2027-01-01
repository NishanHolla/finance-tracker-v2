import { calculateTxnId } from '../utils/transaction-id';
import { accountId, InputError, positiveMoney, validDate } from './ledger-movements';
import { BANK_TYPES, matchBankTransfers } from './bank-transfers';
import {afterImportReconciliation} from './reconciliation';
import {restoreActivity} from './activity-memory';

export async function importStatement(db: any, body: any) {
  const id = accountId(body.target_account_id);
  if (!Array.isArray(body.transactions) || !body.transactions.length || body.transactions.length > 5000) throw new InputError('Select between 1 and 5,000 staged bank-statement rows.');
  const ids = [...new Set(body.transactions.map((r: any) => accountId(r.statement_id)))];
  let owner=0;
  const imported=await db.$transaction(async (tx: any) => {
    const account = await tx.financialAccount.findUnique({ where: { id }, include: { product: true } });
    if (!account || !account.isActive || !BANK_TYPES.includes(account.product.type)) throw new InputError('Statements require an open bank account.');
    owner=account.userId;
    // Serialize imports and transfer matching for all accounts owned by this user.
    await tx.$queryRaw`SELECT id FROM public.financial_accounts WHERE "userId" = ${account.userId} ORDER BY id FOR UPDATE`;
    const staged = await tx.statementTransaction.findMany({ where: { id: { in: ids }, accountId: id } });
    if (staged.length !== ids.length) throw new InputError('Rows must come from statements staged for this bank account. Re-upload legacy or unassigned rows.');
    const rows = staged.map((row: any) => {
      const debit = Number(row.debit ?? 0), credit = Number(row.credit ?? 0);
      if ((debit > 0) === (credit > 0) || debit < 0 || credit < 0) throw new InputError('Review the debit/credit amounts before import.');
      const timestamp = validDate(row.txnDate), amount = positiveMoney(String(debit > 0 ? row.debit : row.credit));
      const direction = debit > 0 ? 'DEBIT' : 'CREDIT', description = row.description ?? '';
      const key = calculateTxnId({ date: timestamp, direction, amount: amount.toString(), description });
      return { accountId: id, timestamp, amount, direction, status: 'POSTED', notes: description, referenceId: key, importKey: key, source: 'BANK_STATEMENT', sourceStatementId: row.sourceStatementId || null,...(row.sourceEvidence?{sourceEvidence:row.sourceEvidence}:{}) };
    });
    const existing = await tx.transaction.findMany({ where: { accountId: id, source: 'BANK_STATEMENT' } });
    const seen = new Set(existing.map((r: any) => r.importKey));
    const fresh = rows.filter((r: any) => { if (seen.has(r.importKey)) return false; seen.add(r.importKey); return true; });
    // Legacy fingerprints must not suppress the verified statement entry.
    const keys = fresh.map((r: any) => r.importKey);
    await tx.transaction.updateMany({ where: { accountId: id, source: 'LEGACY', importKey: { in: keys } }, data: { importKey: null } });
    const result = fresh.length ? await tx.transaction.createMany({ data: fresh, skipDuplicates: true }) : { count: 0 };
    // A later retained upload can supply the first original-file link for an existing entry.
    const sources = new Map<string, string[]>();
    for(const row of rows)if(row.sourceStatementId){const keys=sources.get(row.sourceStatementId)||[];keys.push(row.importKey);sources.set(row.sourceStatementId,keys);}
    for(const [sourceStatementId,importKeys] of sources)await tx.transaction.updateMany({where:{accountId:id,source:'BANK_STATEMENT',sourceStatementId:null,importKey:{in:importKeys}},data:{sourceStatementId}});

    if(tx.activityMemory&&fresh.length)await restoreActivity(tx,id,'BANK',undefined,fresh.map((r:any)=>r.importKey));
    const matchedTransfers = 0;
    const importedRows=await tx.transaction.findMany({where:{accountId:id,source:'BANK_STATEMENT',importKey:{in:rows.map((r:any)=>r.importKey)}},select:{id:true}});
    return { transactionIds:importedRows.map((r:any)=>r.id), success: true, count: result.count, skipped: rows.length - result.count, matchedTransfers };
  }, { timeout: 30000 });
  if(db.reconciliationRun&&!body.deferReconciliation){const automation=await afterImportReconciliation(db,owner);return {...imported,automation,matchedTransfers:'selfTransfers' in automation?automation.selfTransfers:0};}
  if(db.reconciliationRun)await db.reconciliationRun.upsert({where:{userId:owner},create:{userId:owner,status:'PENDING'},update:{status:'PENDING'}}).catch(()=>{});
  return imported;
}
