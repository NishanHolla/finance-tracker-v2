import {enabledChannelRules,changeChannelRules} from '@/lib/channels/service';
import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {accountId,InputError} from '@/lib/services/ledger-movements';
import {SPENDING_CHANNELS,resolveSpendingChannel} from '@/lib/channels/resolve';
import {resolveTag,orderedRules,protectedCategory} from '@/lib/tags/resolve';
import {enabledRules} from '@/lib/tags/service';
export const PATCH=withWorkspace(async(request,context,{prisma,id:workspaceId})=>{
 const {id}=await context.params;const body=await request.json();
 if(!body||!Object.hasOwn(body,'channel')||(body.channel!==null&&(typeof body.channel!=='string'||!Object.hasOwn(SPENDING_CHANNELS,body.channel))))throw new InputError('Choose a channel or automatic detection.');
 if(body.scope!=null&&!['TRANSACTION','NARRATION'].includes(body.scope))throw new InputError('Choose this transaction or matching narrations.');
 if(body.scope==='NARRATION')return NextResponse.json(await changeChannelRules(prisma,workspaceId,{...body,action:'save',transactionId:accountId(id)}));
 return prisma.$transaction(async tx=>{
 const row=await tx.transaction.findUnique({where:{id:accountId(id)},include:{tagSelection:{include:{tag:true}},auditLabel:true,paymentInstrument:true}});
 if(!row||row.source!=='BANK_STATEMENT'||row.status!=='POSTED')throw new InputError('Choose a posted bank-statement entry.',404);
 if(protectedCategory(row)==='TRANSFER')throw new InputError('Matched own-account transfers are excluded from spending and cannot be reclassified through a channel.');
 const effectiveTag=resolveTag(row,orderedRules(await enabledRules(tx)));
 if(row.direction!=='DEBIT'&&effectiveTag.category!=='REFUND')throw new InputError('Channel corrections apply to outgoing payments and spending refunds.');
 await tx.transaction.update({where:{id:row.id},data:{paymentChannelOverride:body.channel}});
 return NextResponse.json({...resolveSpendingChannel({...row,effectiveTag,paymentChannelOverride:body.channel},await enabledChannelRules(tx)),paymentChannelOverride:body.channel});
 });
});
