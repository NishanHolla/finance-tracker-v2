import {createHash} from 'node:crypto';
import {calculateTxnId} from '../utils/transaction-id';
import {transferCandidates} from './bank-transfers';
import {isCardRepayment} from './card-breakdown';
import {bankDay,paise,paymentIdentity,sharedReference} from './payment-identity';
import {cardPaymentIssuerFromNarration} from '../tags/card-payment-ifsc';

export const bankActivityKey=(r:any)=>`BANK:${r.accountId}:${r.importKey||calculateTxnId({date:r.timestamp,direction:r.direction,amount:r.amount,description:r.notes||''})}`;
export const cardActivityKey=(r:any)=>`CARD:${r.accountId}:${r.fingerprint}`;
export const candidateKey=(type:string,left:string,right:string)=>createHash('sha256').update(JSON.stringify([type,left,right])).digest('hex');
export const unclassified=(r:any)=>r.effectiveTag?.category==='UNCLASSIFIED'&&!r.effectiveTag?.hasTagOverride&&!r.transferGroup;
export type ReconciliationCandidate={key:string;type:'SELF_TRANSFER'|'CARD_PAYMENT';leftKey:string;rightKey:string;leftId:number;rightId:number;automatic:boolean;reason:string;left:any;right:any;cardAccountId?:number;statementId?:string};
const summary=(r:any)=>({id:r.id,accountId:r.accountId,account:r.account?.nickname||r.account?.product?.name||'Account',date:bankDay(r.timestamp),amount:Number(r.amount),direction:r.direction,description:r.notes||r.description||'',sourceStatementId:r.sourceStatementId||null});
export function reconciliationCandidates(bank:any[],cards:any[],accounts:any[]):ReconciliationCandidate[]{
 const rows=new Map(bank.map(r=>[r.id,r])),result:ReconciliationCandidate[]=[];
 for(const pair of transferCandidates(bank)){
  const left=rows.get(pair.debitId)!,right=rows.get(pair.creditId)!;
  if(!unclassified(left)&&!unclassified(right)&&!pair.automatic)continue;
  if(!pair.strong&&bankDay(left.timestamp)!==bankDay(right.timestamp))continue;
  const leftKey=bankActivityKey(left),rightKey=bankActivityKey(right);
  result.push({key:candidateKey('SELF_TRANSFER',leftKey,rightKey),type:'SELF_TRANSFER',leftKey,rightKey,leftId:left.id,rightId:right.id,automatic:Boolean(pair.automatic),reason:pair.reason,left:summary(left),right:summary(right)});
 }
 const receipts=new Map<string,any[]>(),seen=new Set<string>();
 for(const line of cards){
  const key=cardActivityKey(line);if(seen.has(key))continue;seen.add(key);
  if(line.direction!=='CREDIT'||paise(line.amount)<=0||!isCardRepayment(line.description)||line.hasTagOverride&&line.effectiveTag.category!=='TRANSFER')continue;
  const amount=String(paise(line.amount)),bucket=receipts.get(amount)||[];bucket.push(line);receipts.set(amount,bucket);
 }
 const cardPairs:ReconciliationCandidate[]=[];
 for(const row of bank){
  if(row.direction!=='DEBIT'||row.transferGroup||!['UNCLASSIFIED','CARD_PAYMENT'].includes(row.effectiveTag.category)||row.effectiveTag.hasTagOverride&&row.effectiveTag.category!=='CARD_PAYMENT')continue;
  const identity=paymentIdentity(row.notes||''),issuer=cardPaymentIssuerFromNarration(row.notes||'');
  const cardIds=row.paymentInstrument?.kind==='CREDIT_CARD'?[row.paymentInstrument.accountId]:identity.endings.length?accounts.filter(a=>a.product.type==='CREDIT_CARD'&&identity.endings.includes(a.maskedNumber?.slice(-4))).map(a=>a.id):[];
  const matches=(receipts.get(String(paise(row.amount)))||[]).filter(line=>{
   const gap=(Date.parse(bankDay(line.timestamp))-Date.parse(bankDay(row.timestamp)))/86400000;
   if(gap< -1||gap>5||line.sourceDetails?.dateEstimated||line.sourceDetails?.sourceDateMissing&&line.sourceDetails?.dateBasis!=='USER_REVIEWED')return false;
   if(cardIds.length&&!cardIds.includes(line.accountId))return false;
   if(issuer&&!new RegExp(issuer==='sbi'?'state bank|sbi':issuer,'i').test(line.account?.product?.bank?.name||line.account?.nickname||''))return false;
   return true;
  });
  for(const line of matches){
   const shared=sharedReference(row.notes||'',line.description),sameIssuer=/\bIFT/.test(row.notes||'')&&row.account.product.bankId===line.account.product.bankId;
   const marker=row.effectiveTag.category==='CARD_PAYMENT'||Boolean(issuer)||/credit.?card|ccpay\.|billpay|cred[ .]club|cheq|utkarsh supercard|edge csb|aucc\./i.test(row.notes||'');
   const leftKey=bankActivityKey(row),rightKey=cardActivityKey(line);
   cardPairs.push({key:candidateKey('CARD_PAYMENT',leftKey,rightKey),type:'CARD_PAYMENT',leftKey,rightKey,leftId:row.id,rightId:line.id,cardAccountId:line.accountId,statementId:line.statementId,automatic:shared||sameIssuer||marker||cardIds.length===1,reason:shared?'Shared reference and exact repayment amount':sameIssuer?'Same-bank IFT and exact card repayment amount/date':marker||cardIds.length?'Card bill identity and exact repayment receipt':'Exact amount and nearby card repayment credit; confirm the purpose',left:summary(row),right:summary(line)});
  }
 }
 for(const pair of cardPairs){
  const shared=pair.reason.startsWith('Shared reference');
  const competitors=cardPairs.filter(p=>(p.leftId===pair.leftId||p.rightKey===pair.rightKey)&&(!shared||p.reason.startsWith('Shared reference')));
  pair.automatic=pair.automatic&&competitors.length===1;
  // Already classified bills may gain links silently; they never generate classification questions.
  if(pair.automatic||unclassified(rows.get(pair.leftId)))result.push(pair);
 }
 // A debit with competing bank-transfer and card-repayment evidence must be reviewed.
 const conflicts=new Set(result.filter(pair=>pair.automatic&&result.some(other=>other.automatic&&other.type!==pair.type&&other.leftId===pair.leftId)).map(pair=>pair.leftId));
 for(const pair of result)if(conflicts.has(pair.leftId)){pair.automatic=false;pair.reason='Competing bank-transfer and card-repayment evidence';}
 return result.sort((a,b)=>Number(b.automatic)-Number(a.automatic)||b.left.amount-a.left.amount||a.key.localeCompare(b.key));
}
