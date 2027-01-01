import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {accountId} from '@/lib/services/ledger-movements';
import {transactionNoteFromBody} from '@/lib/services/transaction-notes';

export const PATCH=withWorkspace(async(request,context,{prisma})=>{
 const {id}=await context.params;
 const updated=await prisma.cardStatementLine.update({
  where:{id:accountId(id)},
  data:{userNote:transactionNoteFromBody(await request.json())},
  select:{userNote:true},
 });
 return NextResponse.json({userNote:updated.userNote});
});
