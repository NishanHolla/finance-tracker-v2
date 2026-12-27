import { prisma } from '../prisma';
import { auditDate } from './audit-validation';
import { buildAuditReport, todayInIndia } from './audit-report';
import { InputError } from './ledger-movements';
export async function auditData(asOf = todayInIndia()) {
  auditDate(asOf);
  if (asOf > todayInIndia()) throw new InputError('The audit cutoff cannot be in the future.');
  const [profile, jobs, events, accounts, transactions, goldRate, stagingCount, answers, documents] = await Promise.all([
    prisma.auditProfile.findUnique({ where: { id: 1 } }),
    prisma.auditJob.findMany({ include: { months: true }, orderBy: { startDate: 'asc' } }),
    prisma.auditEvent.findMany({ orderBy: { date: 'desc' } }),
    prisma.financialAccount.findMany({ include: { product: { include: { bank: true } }, emis: true } }),
    prisma.transaction.findMany({ where: { source: 'BANK_STATEMENT', status: 'POSTED', timestamp: { lt: new Date(new Date(asOf + 'T00:00:00Z').getTime() + 86400000) } }, include: { auditLabel: true, merchant: true, account: { include: { product: true } } } }),
    prisma.goldRate.findUnique({ where: { id: 1 } }), prisma.statementTransaction.count(), prisma.auditAnswer.findMany(),
    prisma.auditDocument.findMany({ select: { id: true, filename: true, size: true, kind: true, note: true, jobId: true, month: true, createdAt: true }, orderBy: { createdAt: 'desc' } }),
  ]);
  if (profile?.openingDate && profile.openingDate.toISOString().slice(0, 10) > asOf) throw new InputError('The cutoff must be on or after the opening date.');
  const report = buildAuditReport({ profile, jobs, events, transactions, accounts, goldRate: goldRate?.perGram ?? null, stagingCount, answers, asOf });
  return { profile, jobs, events, documents, ...report };
}
