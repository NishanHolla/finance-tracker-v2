import {randomUUID} from 'node:crypto';
import {AUTOMATION_VERSION} from '../tags/defaults';
import {bankDay,paymentIdentity} from './payment-identity';
import {statementPaymentIds} from './card-breakdown';

/** State is workspace-scoped and application holds the workspace/account locks. */
export async function applyAutomaticBatch(tx:any,userId:number,candidates:any[],state:any){
 if(!candidates.length)return {selfTransfers:0,cardPayments:0};
 const bank=new Map<number,any>(state.bank.map((r:any)=>[r.id,r])),cards=new Map<number,any>(state.cards.map((r:any)=>[r.id,r]));
 const groups:any[]=[],payments:any[]=[],links:any[]=[],decisions:any[]=[],profiles=new Map<number,any>();
 const instruments=await tx.paymentInstrument.findMany({where:{kind:'CREDIT_CARD'}});
 const needed=[...new Set<number>(candidates.filter(c=>c.type==='CARD_PAYMENT').map(c=>c.cardAccountId))];
 for(const accountId of needed)if(!instruments.some((i:any)=>i.accountId===accountId)){
  const account=state.accounts.find((a:any)=>a.id===accountId);
  instruments.push(await tx.paymentInstrument.create({data:{userId,accountId,kind:'CREDIT_CARD',name:account.nickname||account.product.name,lastFour:account.maskedNumber?.slice(-4)||null,isActive:account.isActive}}));
 }
 const consumedBank=new Set<number>(),consumedRight=new Set<string>();
 for(const c of candidates){
  if(consumedBank.has(c.leftId)||consumedRight.has(c.rightKey))continue;
  const left=bank.get(c.leftId)!,right=c.type==='SELF_TRANSFER'?bank.get(c.rightId)!:cards.get(c.rightId)!;
  const before={left:{automation:left.automation||null,transferGroup:left.transferGroup||null,paymentInstrumentId:left.paymentInstrumentId||null},right:{transferGroup:right.transferGroup||null},statementId:null as string|null};
  if(c.type==='SELF_TRANSFER'){
   const group=randomUUID();groups.push({id:left.id,group},{id:right.id,group});consumedBank.add(right.id);
   for(const [from,to] of [[left,right],[right,left]]){
    const vpas=paymentIdentity(from.notes||'').vpas;if(!c.automatic||!c.reason.startsWith('Shared payment reference')||vpas.length!==1)continue;
    const aliases=profiles.get(to.accountId)||state.accounts.find((a:any)=>a.id===to.accountId)?.identityAliases||{};
    profiles.set(to.accountId,{...aliases,vpas:[...new Set([...(aliases.vpas||[]),...vpas])]});
   }
  }else{
   const automation={kind:'SPENDING',name:'Card bills',reason:c.reason,version:AUTOMATION_VERSION};
   payments.push({bankId:left.id,cardId:right.id,instrumentId:left.paymentInstrumentId||instruments.find((i:any)=>i.accountId===right.accountId).id,automation,evidence:{reason:c.reason,version:AUTOMATION_VERSION}});
   const prior=state.statements.filter((s:any)=>s.accountId===right.accountId&&s.periodEnd&&bankDay(s.periodEnd)<bankDay(right.timestamp)&&(Date.parse(bankDay(right.timestamp))-Date.parse(bankDay(s.periodEnd)))<=35*86400000).sort((a:any,b:any)=>bankDay(b.periodEnd).localeCompare(bankDay(a.periodEnd)));
   if(prior.length&&!(prior[1]&&bankDay(prior[0].periodEnd)===bankDay(prior[1].periodEnd))){
    const statement=prior[0],linked=state.statements.some((s:any)=>statementPaymentIds(s).includes(left.id));
    const overlap=state.statements.some((s:any)=>s.id!==statement.id&&s.accountId===statement.accountId&&statementPaymentIds(s).length&&s.lines.some((line:any)=>statement.lines.some((other:any)=>other.fingerprint===line.fingerprint)));
    if(!linked&&!overlap){links.push({statementId:statement.id,bankId:left.id,evidence:{reason:c.reason,version:AUTOMATION_VERSION}});before.statementId=statement.id;statement.payments.push({billTransactionId:left.id});}
   }
  }
  consumedBank.add(left.id);consumedRight.add(c.rightKey);
  decisions.push({key:c.key,type:c.type,status:state.decisions.find((d:any)=>d.key===c.key)?.status==='CONFIRMED'?'CONFIRMED':'AUTO',evidence:{...c,before,after:{paymentInstrumentId:payments.find(p=>p.bankId===left.id)?.instrumentId||left.paymentInstrumentId||null},version:AUTOMATION_VERSION}});
 }
 if(groups.length){const data=JSON.stringify(groups);const changed=await tx.$executeRaw`UPDATE public.transactions t SET "transferGroup"=c."group" FROM jsonb_to_recordset(${data}::jsonb) AS c(id int,"group" text) WHERE t.id=c.id AND t."transferGroup" IS NULL AND EXISTS(SELECT 1 FROM public.financial_accounts a WHERE a.id=t."accountId" AND a."userId"=${userId})`;if(changed!==groups.length)throw Error('Transfer batch changed during reconciliation');}
 if(payments.length){
  const data=JSON.stringify(payments);
  const inserted=await tx.$executeRaw`INSERT INTO public.card_receipt_matches ("userId","bankTransactionId","cardLineId",evidence) SELECT ${userId},c."bankId",c."cardId",c.evidence FROM jsonb_to_recordset(${data}::jsonb) AS c("bankId" int,"cardId" int,evidence jsonb) JOIN public.transactions t ON t.id=c."bankId" AND t.direction='DEBIT' JOIN public.financial_accounts a ON a.id=t."accountId" AND a."userId"=${userId} JOIN public.card_statement_lines l ON l.id=c."cardId" AND l.direction='CREDIT' JOIN public.card_statements s ON s.id=l."statementId" AND s."userId"=${userId} WHERE t.amount=l.amount ON CONFLICT DO NOTHING`;
  if(inserted!==payments.length)throw Error('Receipt capacity changed during reconciliation');
  await tx.$executeRaw`UPDATE public.transactions t SET automation=c.automation,"paymentInstrumentId"=c."instrumentId" FROM jsonb_to_recordset(${data}::jsonb) AS c("bankId" int,"instrumentId" int,automation jsonb) WHERE t.id=c."bankId" AND EXISTS(SELECT 1 FROM public.financial_accounts a WHERE a.id=t."accountId" AND a."userId"=${userId})`;
 }
 if(links.length){const data=JSON.stringify(links);
  const inserted=await tx.$executeRaw`INSERT INTO public.card_statement_payments ("userId","statementId","billTransactionId","matchEvidence") SELECT ${userId},c."statementId",c."bankId",c.evidence FROM jsonb_to_recordset(${data}::jsonb) AS c("statementId" text,"bankId" int,evidence jsonb) JOIN public.card_statements s ON s.id=c."statementId" AND s."userId"=${userId} JOIN public.transactions t ON t.id=c."bankId" JOIN public.financial_accounts a ON a.id=t."accountId" AND a."userId"=${userId} ON CONFLICT DO NOTHING`;
  if(inserted!==links.length)throw Error('Statement allocation changed during reconciliation');
  await tx.$executeRaw`UPDATE public.card_statements s SET "billTransactionId"=c."bankId","updatedAt"=CURRENT_TIMESTAMP FROM (SELECT "statementId",MIN("bankId") AS "bankId" FROM jsonb_to_recordset(${data}::jsonb) AS j("statementId" text,"bankId" int) GROUP BY "statementId") c WHERE s.id=c."statementId" AND s."userId"=${userId} AND s."billTransactionId" IS NULL`;
 }
 if(profiles.size){const data=JSON.stringify([...profiles].map(([id,aliases])=>({id,aliases})));await tx.$executeRaw`UPDATE public.financial_accounts a SET "identityAliases"=c.aliases,"updatedAt"=CURRENT_TIMESTAMP FROM jsonb_to_recordset(${data}::jsonb) AS c(id int,aliases jsonb) WHERE a.id=c.id AND a."userId"=${userId}`;}
 if(decisions.length){const data=JSON.stringify(decisions);await tx.$executeRaw`INSERT INTO public.reconciliation_decisions ("userId",key,type,status,evidence,"updatedAt") SELECT ${userId},c.key,c.type,c.status,c.evidence,CURRENT_TIMESTAMP FROM jsonb_to_recordset(${data}::jsonb) AS c(key text,type text,status text,evidence jsonb) ON CONFLICT ("userId",key) DO UPDATE SET status=EXCLUDED.status,evidence=EXCLUDED.evidence,"updatedAt"=CURRENT_TIMESTAMP`;}
 return {selfTransfers:groups.length/2,cardPayments:payments.length};
}

export async function applyContextBatch(tx:any,userId:number,bank:Map<number,any>,cards:Map<number,any>){
 if(bank.size){const data=JSON.stringify([...bank].map(([id,automation])=>({id,automation})));await tx.$executeRaw`UPDATE public.transactions t SET automation=c.automation FROM jsonb_to_recordset(${data}::jsonb) AS c(id int,automation jsonb) WHERE t.id=c.id AND EXISTS(SELECT 1 FROM public.financial_accounts a WHERE a.id=t."accountId" AND a."userId"=${userId})`;}
 if(cards.size){const data=JSON.stringify([...cards].map(([id,automation])=>({id,automation})));await tx.$executeRaw`UPDATE public.card_statement_lines l SET automation=c.automation FROM jsonb_to_recordset(${data}::jsonb) AS c(id int,automation jsonb) WHERE l.id=c.id AND EXISTS(SELECT 1 FROM public.card_statements s WHERE s.id=l."statementId" AND s."userId"=${userId})`;}
}
