import {enabledChannelRules} from '../channels/service';
import { applyResolvedTags } from '../tags/resolve';
import { enabledRules } from '../tags/service';
import { prisma } from '../prisma';
import { auditDate } from './audit-validation';
import { buildAuditReport, todayInIndia } from './audit-report';
import { InputError } from './ledger-movements';
export async function auditData(asOf = todayInIndia(), db = prisma) {
  auditDate(asOf);
  if (asOf > todayInIndia()) throw new InputError('The audit cutoff cannot be in the future.');
  const [profile, jobs, events, accounts, transactions, goldRate, stagingCount, answers, documents] = await Promise.all([
    db.auditProfile.findUnique({ where: { id: 1 } }),
    db.auditJob.findMany({ include: { months: true }, orderBy: { startDate: 'asc' } }),
    db.auditEvent.findMany({ orderBy: { date: 'desc' } }),
    db.financialAccount.findMany({ include: { product: { include: { bank: true } }, emis: true } }),
    db.transaction.findMany({ where: { source: 'BANK_STATEMENT', status: 'POSTED', timestamp: { lt: new Date(new Date(asOf + 'T00:00:00Z').getTime() + 86400000) } }, include: { paymentInstrument:true, tagSelection: {include:{tag:true}}, auditLabel: true, merchant: {include:{category:true}}, account: { include: { product: true } } } }),
    db.goldRate.findUnique({ where: { id: 1 } }), db.statementTransaction.count(), db.auditAnswer.findMany(),
    db.auditDocument.findMany({ select: { id: true, filename: true, size: true, kind: true, note: true, jobId: true, month: true, createdAt: true }, orderBy: { createdAt: 'desc' } }),
  ]);
  if (profile?.openingDate && profile.openingDate.toISOString().slice(0, 10) > asOf) throw new InputError('The cutoff must be on or after the opening date.');
  const resolved=applyResolvedTags(transactions,await enabledRules(db),await enabledChannelRules(db));
  const report = buildAuditReport({ profile, jobs, events, transactions:resolved, accounts, goldRate: goldRate?.perGram ?? null, stagingCount, answers, asOf });
  return { profile, jobs, events, documents, ...report };
}
