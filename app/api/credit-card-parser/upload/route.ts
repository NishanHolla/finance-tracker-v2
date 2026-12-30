import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {accountId,InputError} from '@/lib/services/ledger-movements';
import {archiveStatement} from '@/lib/services/statement-library';
import {extractPdfLines} from '@/lib/parsers/pdf-text';
import {parseCreditCardLines} from '@/lib/parsers/credit-card';
export const runtime='nodejs';
export const POST=withWorkspace(async(request,_context,{id,prisma})=>{
 if(Number(request.headers.get('content-length')||0)>11*1024*1024)throw new InputError('Choose a PDF up to 10 MB.');
 const form=await request.formData(),file=form.get('file');
 const account=await prisma.financialAccount.findUnique({where:{id:accountId(form.get('accountId'))},include:{product:true}});
 if(!account||account.product.type!=='CREDIT_CARD')throw new InputError('Choose a credit-card account in this workspace.');
 if(!(file instanceof File)||!file.size||file.size>10*1024*1024)throw new InputError('Choose a credit-card PDF up to 10 MB.');
 const rows=parseCreditCardLines(await extractPdfLines(new Uint8Array(await file.arrayBuffer())));
 if(!rows.length)throw new InputError('No supported card rows found. Text-based PDFs with complete dates are supported; image-only or unfamiliar layouts need another statement format.');
 const archived=form.get('saveOriginal')==='true'?await archiveStatement(prisma,id,{file,kind:'CREDIT_CARD',accountId:account.id,name:form.get('name'),periodStart:form.get('periodStart'),periodEnd:form.get('periodEnd')}):{};
 return NextResponse.json({rows,...archived},{headers:{'Cache-Control':'no-store'}});
});
