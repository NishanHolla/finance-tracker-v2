import { changeTags } from '@/lib/tags/service';
import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { NextRequest, NextResponse } from 'next/server';
import { auditData } from '@/lib/services/audit-data';
import { AUDIT_CATEGORIES, ledgerCategory } from '@/lib/services/audit-report';
import { auditDate, auditMoney, auditText, salaryValues, eventData } from '@/lib/services/audit-validation';
import { accountId, InputError } from '@/lib/services/ledger-movements';

export const GET = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try { return NextResponse.json(await auditData(new URL(request.url).searchParams.get('asOf') ?? undefined, prisma), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) { return failure(error); }
});

export const POST = withWorkspace(async (request: NextRequest, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object') throw new InputError('Invalid audit request.');
    if (body.action === 'profile') {
      const data: any = { openingDate: auditDate(body.openingDate, true), reportedOn: auditDate(body.reportedOn, true), notes: auditText(body.notes, 'notes') };
      for (const key of ['openingCash', 'openingInvestments', 'openingPF', 'openingLiabilities', 'reportedCash', 'reportedInvestments', 'reportedPF', 'reportedLiabilities']) data[key] = auditMoney(body[key], true);
      await prisma.auditProfile.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    } else if (body.action === 'job') {
      const startDate = auditDate(body.startDate)!, endDate = auditDate(body.endDate, true);
      if (endDate && endDate < startDate) throw new InputError('Job end date must follow the start date.');
      const data: any = { employer: auditText(body.employer, 'employer', true, 200), title: auditText(body.title, 'job title', false, 200), startDate, endDate, notes: auditText(body.notes, 'notes'), ...salaryValues(body, true) };
      if (body.id) await prisma.auditJob.update({ where: { id: accountId(body.id) }, data });
      else await prisma.auditJob.create({ data });
    } else if (body.action === 'month') {
      const jobId = accountId(body.jobId), month = auditText(body.month, 'month', true, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new InputError('Use a valid salary month.');
      const job = await prisma.auditJob.findUnique({ where: { id: jobId } });
      if (!job) throw new InputError('Job not found.', 404);
      if (month < job.startDate.toISOString().slice(0, 7) || (job.endDate && month > job.endDate.toISOString().slice(0, 7))) throw new InputError('The month must fall within this job.');
      const data: any = { ...salaryValues(body), notes: auditText(body.notes, 'notes') };
      await prisma.auditSalaryMonth.upsert({ where: { jobId_month: { jobId, month } }, create: { jobId, month, ...data }, update: data });
    } else if (body.action === 'event') {
      const data = { ...eventData(body), userId: workspaceId };
      if (body.id) await prisma.auditEvent.update({ where: { id: accountId(body.id) }, data }); else await prisma.auditEvent.create({ data });
    } else if (body.action === 'answer') {
      const key = auditText(body.key, 'question key', true, 80), context = auditText(body.context, 'question context', true, 1000), answer = auditText(body.answer, 'answer', true);
      if (!/^[a-z0-9-]+$/.test(key)) throw new InputError('Invalid question key.');
      await prisma.auditAnswer.upsert({ where: { userId_key: { userId: workspaceId, key } }, create: { userId: workspaceId, key, context, answer }, update: { context, answer } });
    } else if (body.action === 'classify') {
      const id = accountId(body.transactionId);
      if (!AUDIT_CATEGORIES.includes(body.category)) throw new InputError('Invalid classification.');
      const tx = await prisma.transaction.findUnique({ where: { id }, include: { auditLabel: true } });
      if (tx && tx.source !== 'BANK_STATEMENT') throw new InputError('Only bank-statement entries can be classified.');
      if (body.category === 'TRANSFER' && !tx?.transferGroup) throw new InputError('Match both statement entries in Transactions before classifying an own-account transfer.');
      if (!tx) throw new InputError('Transaction not found.', 404);
      if ((tx.transferGroup || /^(transfer|repayment|emi)_/.test(tx.referenceId ?? '')) && body.category !== ledgerCategory(tx)) throw new InputError('Paired transfers and principal payments are automatically excluded.');
      if (['INCOME', 'REFUND'].includes(body.category) && tx.direction !== 'CREDIT') throw new InputError('Income/refunds must be credit entries.');
      if (['EXPENSE', 'TAX', 'CARD_PAYMENT'].includes(body.category) && tx.direction !== 'DEBIT') throw new InputError('Expenses/taxes must be debit entries.');
      if(body.category==='UNCLASSIFIED')await changeTags(prisma,workspaceId,{action:'clear',transactionId:id});
      else if(body.category!=='TRANSFER') {
        const map:Record<string,string>={INCOME:'INCOME',EXPENSE:'SPENDING',REFUND:'SPENDING',TAX:'TAX',CARD_PAYMENT:'CARD_PAYMENT',INVESTMENT:'INVESTMENT',SAVINGS:'SAVINGS',LOAN_PRINCIPAL:'LOAN_PRINCIPAL',IGNORE:'IGNORE'};
        const name=body.spendingCategory||({INCOME:'Other income',EXPENSE:'Other spending',REFUND:'Other spending',TAX:'Tax',CARD_PAYMENT:'Card bills',INVESTMENT:'Investments',SAVINGS:'Savings',LOAN_PRINCIPAL:'Loan repayments',IGNORE:'Excluded'} as Record<string,string>)[body.category];
        const tag=await prisma.tag.upsert({where:{userId_name:{userId:workspaceId,name}},create:{userId:workspaceId,name,kind:map[body.category],color:'#6366f1'},update:{}});
        if(tag.kind!==map[body.category])throw new InputError('This tag name already has another financial meaning. Choose a different name.');
        await changeTags(prisma,workspaceId,{action:'assign',scope:'TRANSACTION',transactionId:id,tagId:tag.id});
      }
    } else if (body.action === 'delete') {
      if (body.entity === 'job') await prisma.auditJob.delete({ where: { id: accountId(body.id) } });
      else if (body.entity === 'month') await prisma.auditSalaryMonth.delete({ where: { id: accountId(body.id) } });
      else if (body.entity === 'event') await prisma.auditEvent.delete({ where: { id: accountId(body.id) } });
      else throw new InputError('Invalid item type.');
    } else throw new InputError('Unknown audit action.');
    return NextResponse.json({ success: true });
  } catch (error) { return failure(error); }
});
function failure(error: unknown) {
  if ((error as any)?.code === 'P2025') return workspaceFailure(error);
  if (error instanceof InputError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof SyntaxError) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  console.error('Audit request failed');
  return NextResponse.json({ error: 'Unable to save or load audit data. Please retry.' }, { status: 500 });
}
