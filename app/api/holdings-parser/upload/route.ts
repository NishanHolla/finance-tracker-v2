import { withWorkspace } from '@/lib/workspaces/server';
import { archiveStatement } from '@/lib/services/statement-library';
import { NextResponse } from 'next/server';
import { extractPdfLines } from '@/lib/parsers/pdf-text';
import { parseHoldingsLines } from '@/lib/parsers/holdings';
import { InputError } from '@/lib/services/ledger-movements';
export const runtime = 'nodejs';
export const POST=withWorkspace(async(request,_context,{id:workspaceId,prisma})=>{
  let archived:any=null;
  try {
    if(Number(request.headers.get('content-length')||0)>11*1024*1024)throw new InputError('Choose a PDF up to 10 MB.');
    const form=await request.formData();const file=form.get('file');
    if(!(file instanceof File)||!file.size||file.size>10*1024*1024)throw new InputError('Choose a holdings PDF up to 10 MB.');
    if(form.get('saveOriginal')==='true')archived=await archiveStatement(prisma,workspaceId,{file,kind:'HOLDINGS',accountId:form.get('accountId'),name:form.get('name'),periodStart:form.get('periodStart'),periodEnd:form.get('periodEnd')});
    const lines=await extractPdfLines(new Uint8Array(await file.arrayBuffer()));
    const result = parseHoldingsLines(lines);
    return NextResponse.json({...result,...(archived||{})}, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (!(error instanceof InputError)) console.error('PDF parser runtime failure:', error instanceof Error ? error.message : 'Unknown runtime error');
    return NextResponse.json({ error: error instanceof InputError ? error.message : 'Could not parse this PDF. Please review its format.', ...(archived||{}) }, { status: error instanceof InputError ? error.status : 500 });
  }
});
