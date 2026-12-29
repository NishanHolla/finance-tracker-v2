import { withWorkspace, workspaceFailure, type WorkspaceContext } from '@/lib/workspaces/server';
import { archiveStatement } from '@/lib/services/statement-library';
import { NextResponse } from 'next/server';
import { assertBankStatement } from '@/lib/services/bank-transfers';
import { extractPdfLines } from '@/lib/parsers/pdf-text';
import { parseStatementLines } from '@/lib/parsers/statement';
import { accountId, InputError } from '@/lib/services/ledger-movements';
export const runtime = 'nodejs';
export const POST = withWorkspace(async (request: Request, _routeContext: any, { id: workspaceId, prisma }: WorkspaceContext) => {
  let archived: any = null;
  try {
    if (Number(request.headers.get('content-length') ?? 0) > 11 * 1024 * 1024) throw new InputError('Upload a PDF up to 10 MB.');
    const form = await request.formData();
    const account = await prisma.financialAccount.findUnique({ where: { id: accountId(form.get('accountId')) }, include: { product: true } });
    if (!account || !account.isActive || !['SAVINGS','CURRENT','DEBIT_CARD'].includes(account.product.type)) throw new InputError('Select an open bank account before uploading.');
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0 || file.size > 10 * 1024 * 1024) throw new InputError('Choose a bank statement PDF.');
    if(form.get('saveOriginal')==='true')archived=await archiveStatement(prisma,workspaceId,{file,kind:'BANK',accountId:account.id,name:form.get('name'),periodStart:form.get('periodStart'),periodEnd:form.get('periodEnd')});
    const lines = await extractPdfLines(new Uint8Array(await file.arrayBuffer()));
    assertBankStatement(lines);
    const result = parseStatementLines(lines);
    if (!result.length) throw new InputError('No supported transaction rows found. Check the statement layout; no data has been imported.');
    return NextResponse.json({rows:result,...(archived||{})}, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!(error instanceof InputError)) console.error('PDF parser runtime failure:', error instanceof Error ? error.message : 'Unknown runtime error');
    return NextResponse.json({ error: error instanceof InputError ? error.message : 'Could not parse this PDF. Please review its format.', ...(archived||{}) }, { status: error instanceof InputError ? error.status : 500 });
  }
});
