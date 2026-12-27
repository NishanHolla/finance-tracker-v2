import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { InputError } from './ledger-movements';
import type { PdfLine } from '../parsers/pdf-text';

export const BANK_TYPES = ['SAVINGS', 'CURRENT', 'DEBIT_CARD'];
export function assertBankStatement(lines: PdfLine[]) {
  const header = lines.filter(l => l.page === 1).slice(0, 45).map(l => l.text).join(' ');
  if (/credit\s*card\s*(?:statement|number|no\b)|minimum\s+(?:amount\s+)?due|total\s+amount\s+due|payment\s+due\s+date/i.test(header)) {
    throw new InputError('Credit-card statements are not supported. Upload the bank account statement showing the bill payment.');
  }
}
function references(text: string) {
  // Account numbers are not payment references. Require a payment-system/reference label.
  const refs = new Set<string>();
  const pattern = /\b(?:UPI(?:[- /:]+(?:DR|CR))?|UTR|RRN|REF(?:ERENCE)?(?:\s*(?:NO|NUMBER))?|NEFT|IMPS)[ /:#-]+([A-Z0-9]{12,22})\b/g;
  for (const match of text.toUpperCase().matchAll(pattern)) refs.add(match[1]);
  return refs;
}
export function transferCandidates(rows: any[]) {
  const eligible = rows.filter(r => r.source === 'BANK_STATEMENT' && r.status === 'POSTED' && !r.transferGroup && BANK_TYPES.includes(r.account.product.type));
  const pairs: { debitId: number; creditId: number; strong: boolean; reason: string }[] = [];
  for (const debit of eligible.filter(r => r.direction === 'DEBIT')) {
    const refs = references(debit.notes ?? '');
    for (const credit of eligible.filter(r => r.direction === 'CREDIT')) {
      if (debit.accountId === credit.accountId || debit.account.userId !== credit.account.userId || debit.currency !== credit.currency) continue;
      if (!new Prisma.Decimal(debit.amount).eq(credit.amount) || Math.abs(+new Date(debit.timestamp) - +new Date(credit.timestamp)) > 3 * 86400000) continue;
      const strong = [...references(credit.notes ?? '')].some(ref => refs.has(ref));
      pairs.push({ debitId: debit.id, creditId: credit.id, strong, reason: strong ? 'Shared payment reference, equal amount and nearby dates' : 'Equal amount and dates within three days; confirm ownership from the narrations' });
    }
  }
  // A reference is automatic only when neither entry has another possible partner.
  return pairs.map(p => ({ ...p, automatic: p.strong && pairs.filter(q => q.debitId === p.debitId || q.creditId === p.creditId).length === 1 }));
}
export async function linkBankTransfer(tx: any, debitId: number, creditId: number) {
  await tx.$queryRaw`SELECT id FROM public.transactions WHERE id IN (${debitId}, ${creditId}) ORDER BY id FOR UPDATE`;
  const rows = await tx.transaction.findMany({ where: { id: { in: [debitId, creditId] } }, include: { account: { include: { product: true } } } });
  const pair = transferCandidates(rows).find(p => p.debitId === debitId && p.creditId === creditId);
  if (!pair) throw new InputError('Select two unmatched, equal and opposite bank-statement entries for the same owner within three days.');
  const group = randomUUID();
  await tx.transaction.updateMany({ where: { id: { in: [debitId, creditId] } }, data: { transferGroup: group } });
  return group;
}
export async function matchBankTransfers(tx: any, userId: number) {
  const rows = await tx.transaction.findMany({ where: { source: 'BANK_STATEMENT', status: 'POSTED', transferGroup: null, account: { userId } }, include: { account: { include: { product: true } } } });
  let count = 0;
  for (const pair of transferCandidates(rows).filter(p => p.automatic)) { await linkBankTransfer(tx, pair.debitId, pair.creditId); count++; }
  return count;
}
