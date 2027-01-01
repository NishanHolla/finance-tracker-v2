import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { InputError } from './ledger-movements';
import type { PdfLine } from '../parsers/pdf-text';
import {applyResolvedTags} from '../tags/resolve';
import {paymentIdentity,bankDay,paise,identityText} from './payment-identity';

export const BANK_TYPES = ['SAVINGS', 'CURRENT', 'DEBIT_CARD'];
export function assertBankStatement(lines: PdfLine[]) {
  const header = lines.filter(l => l.page === 1).slice(0, 45).map(l => l.text).join(' ');
  if (/credit\s*card\s*(?:statement|number|no\b)|minimum\s+(?:amount\s+)?due|total\s+amount\s+due|payment\s+due\s+date/i.test(header)) {
    throw new InputError('Credit-card statements are not supported. Upload the bank account statement showing the bill payment.');
  }
}
function references(text: string) {
  return new Set(paymentIdentity(text).references);
}
export function transferCandidates(rows: any[]) {
  const eligible = rows.filter(r => r.source === 'BANK_STATEMENT' && r.status === 'POSTED' && !r.transferGroup && BANK_TYPES.includes(r.account.product.type)&&(!r.effectiveTag||['UNCLASSIFIED','TRANSFER'].includes(r.effectiveTag.category))&&(!r.effectiveTag?.hasTagOverride||r.effectiveTag?.category==='TRANSFER')&&paise(r.amount)>0);
  const pairs: { debitId: number; creditId: number; strong: boolean; reason: string; referenceMatch?:boolean; automatic?:boolean }[] = [];
  const buckets=new Map<string,any[]>();
  for(const credit of eligible.filter(r=>r.direction==='CREDIT')){const key=[credit.currency,paise(credit.amount),bankDay(credit.timestamp)].join(':');const list=buckets.get(key)||[];list.push(credit);buckets.set(key,list);}
  for (const debit of eligible.filter(r => r.direction === 'DEBIT')) {
    const refs = references(debit.notes ?? '');
    const possible=Array.from({length:7},(_,i)=>new Date(+new Date(debit.timestamp)+(i-3)*86400000)).flatMap(date=>buckets.get([debit.currency,paise(debit.amount),bankDay(date)].join(':'))||[]);
    for (const credit of possible) {
      if (debit.accountId === credit.accountId || debit.account.userId !== credit.account.userId || debit.currency !== credit.currency) continue;
      if (!new Prisma.Decimal(debit.amount).eq(credit.amount) || Math.abs(+new Date(debit.timestamp) - +new Date(credit.timestamp)) > 3 * 86400000) continue;
      const referenceMatch = [...references(credit.notes ?? '')].some(ref => refs.has(ref));
      const destination=paymentIdentity(debit.notes||''),aliases=credit.account.identityAliases||{};
      const ownedVpa=destination.vpas.some(vpa=>(aliases.vpas||[]).includes(vpa));
      const holder=identityText(credit.account.ownerName||'');
      const ownedAccount=holder.length>=6&&identityText(debit.notes||'').includes(holder)&&destination.endings.includes(String(credit.account.maskedNumber||'').slice(-4))&&destination.ifsc.some(code=>(aliases.ifsc||[]).includes(code));
      const identityMatch=bankDay(debit.timestamp)===bankDay(credit.timestamp)&&(ownedVpa||ownedAccount);
      const strong=referenceMatch||identityMatch;
      const ownerConflict=debit.account.ownerName&&credit.account.ownerName&&identityText(debit.account.ownerName)!==identityText(credit.account.ownerName);
      pairs.push({ debitId: debit.id, creditId: credit.id, strong:strong&&!ownerConflict, referenceMatch, reason: ownerConflict?'Different account holders; confirm ownership scope':referenceMatch ? 'Shared payment reference, equal amount and nearby dates' : identityMatch?'Verified owned destination and exact amount/date':'Equal amount and dates within three days; confirm ownership from the narrations' });
    }
  }
  // A reference is automatic only when neither entry has another possible partner.
  return pairs.map(p => ({ ...p, automatic: p.strong && pairs.filter(q => q.strong&&(!p.referenceMatch||q.referenceMatch)&&(q.debitId === p.debitId || q.creditId === p.creditId)).length === 1 }));
}

export async function linkBankTransfer(tx: any, debitId: number, creditId: number) {
  await tx.$queryRaw`SELECT id FROM public.transactions WHERE id IN (${debitId}, ${creditId}) ORDER BY id FOR UPDATE`;
  const rows = await tx.transaction.findMany({ where: { id: { in: [debitId, creditId] } }, include: { tagSelection:{include:{tag:true}},auditLabel:true,account: { include: { product: true } } } });
  const rules=await tx.narrationTagRule.findMany({where:{enabled:true},include:{tag:true}});
  const pair = transferCandidates(applyResolvedTags(rows,rules)).find(p => p.debitId === debitId && p.creditId === creditId);
  if (!pair) throw new InputError('Select two unmatched, equal and opposite bank-statement entries for the same owner within three days.');
  const group = randomUUID();
  await tx.transaction.updateMany({ where: { id: { in: [debitId, creditId] } }, data: { transferGroup: group } });
  return group;
}
export async function matchBankTransfers(tx: any, userId: number) {
  const rows = await tx.transaction.findMany({ where: { source: 'BANK_STATEMENT', status: 'POSTED', transferGroup: null, account: { userId } }, include: { tagSelection:{include:{tag:true}},auditLabel:true,account: { include: { product: true } } } });
  const rules=await tx.narrationTagRule.findMany({where:{userId,enabled:true},include:{tag:true}});
  let count = 0;
  for (const pair of transferCandidates(applyResolvedTags(rows,rules)).filter(p => p.automatic)) {
    await linkBankTransfer(tx, pair.debitId, pair.creditId);
    count++;
  }
  return count;
}
