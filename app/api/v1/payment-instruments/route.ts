import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {accountId,InputError} from '@/lib/services/ledger-movements';
import {resolveTag,orderedRules} from '@/lib/tags/resolve';
import {enabledRules} from '@/lib/tags/service';
export const GET=withWorkspace(async(request,_context,{prisma})=>{
 const transactionId=new URL(request.url).searchParams.get('transactionId');
 const transaction=transactionId?await prisma.transaction.findUnique({where:{id:accountId(transactionId)},select:{paymentInstrumentId:true,accountId:true}}):null;
 if(transactionId&&!transaction)throw new InputError('Transaction not found.',404);
 return NextResponse.json({transaction,instruments:await prisma.paymentInstrument.findMany({include:{account:{include:{product:true}}},orderBy:{name:'asc'}})},{headers:{'Cache-Control':'no-store'}});
});
export const POST=withWorkspace(async(request,_context,{prisma,id})=>{
 const body=await request.json();
 const text=(key:string,max:number)=>{if(body[key]!=null&&typeof body[key]!=='string')throw new InputError('Invalid instrument details.');const value=(body[key]||'').trim();if(value.length>max)throw new InputError(`${key} is too long.`);return value;};
 const name=text('name',100),kind=body.kind,lastFour=text('lastFour',4);
 if(!name||!['DEBIT_CARD','CREDIT_CARD'].includes(kind)||lastFour&&!/^\d{4}$/.test(lastFour))throw new InputError('Choose a card type, name and optional last four digits.');
 const account=await prisma.financialAccount.findUnique({where:{id:accountId(body.accountId)},include:{product:true}});
 if(!account||!(kind==='CREDIT_CARD'?['CREDIT_CARD']:['SAVINGS','CURRENT','DEBIT_CARD']).includes(account.product.type))throw new InputError('Link debit cards to a bank account and credit cards to their credit-card account.');
 const data={name,kind,accountId:account.id,lastFour:lastFour||null,network:text('network',40)||null,benefits:text('benefits',5000),notes:text('notes',5000),isActive:body.isActive!==false};
 const instrument=body.id?await prisma.paymentInstrument.update({where:{id:accountId(body.id)},data:await (async()=>{const existing=await prisma.paymentInstrument.findUnique({where:{id:accountId(body.id)}});if(!existing)throw new InputError('Instrument not found.',404);if(existing.accountId!==data.accountId||existing.kind!==kind)throw new InputError('Linked account and card type cannot change; add another instrument instead.');return data;})()}):await prisma.paymentInstrument.create({data:{...data,userId:id}});
 return NextResponse.json({instrument});
});
export const PATCH=withWorkspace(async(request,_context,{prisma})=>{
 const body=await request.json();
 return prisma.$transaction(async tx=>{
 const row=await tx.transaction.findUnique({where:{id:accountId(body.transactionId)},include:{tagSelection:{include:{tag:true}},auditLabel:true}});
 if(!row||row.source!=='BANK_STATEMENT'||row.status!=='POSTED')throw new InputError('Choose a posted bank-statement transaction.');
 const instrument=body.instrumentId==null?null:await tx.paymentInstrument.findUnique({where:{id:accountId(body.instrumentId)}});
 if(body.instrumentId!=null&&!instrument)throw new InputError('Instrument not found in this workspace.',404);
 if(instrument){const flow=resolveTag(row,orderedRules(await enabledRules(tx)));if(row.direction!=='DEBIT'||flow.automatic)throw new InputError('Instrument linking requires an outgoing bank payment, not a matched transfer.');if(instrument.kind==='CREDIT_CARD'&&flow.category!=='CARD_PAYMENT')throw new InputError('Classify this payment as Spending → Card bills first.');if(instrument.kind==='DEBIT_CARD'&&(instrument.accountId!==row.accountId||flow.category==='CARD_PAYMENT'))throw new InputError('Choose a debit card linked to this bank account, or a credit card for a card bill.');}
 await tx.transaction.update({where:{id:row.id},data:{paymentInstrumentId:instrument?.id||null}});return NextResponse.json({success:true});
 });
});
