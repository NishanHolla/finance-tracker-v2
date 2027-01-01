import {isCardRepayment,statementPaymentIds} from './card-breakdown';
import {cardPaymentIssuerFromNarration} from '../tags/card-payment-ifsc';
const cents=(amount:unknown)=>Math.round(Number(amount)*100);
const day=(value:unknown)=>new Date(String(value)).toISOString().slice(0,10);
const distance=(a:unknown,b:unknown)=>Math.abs(Date.parse(day(a))-Date.parse(day(b)))/86400000;
function references(text:string){
 const compact=text.replace(/\s+/g,'').toUpperCase();
 return new Set(compact.match(/HDFC[HN]\d{8,}|DP\d{8,}[A-Z0-9]*|\b\d{12}\b/g)||[]);
}
function bankBillMarker(row:any){return row.effectiveTag?.category==='CARD_PAYMENT'||Boolean(cardPaymentIssuerFromNarration(row.notes||''))||/cred[. ]club|\/cred club\/|ib billpay|sbicards|credit ?card|ccbillpay|ccpay\.|utkarsh supercard|edge csb|fcp g?axis|fcpgaxisbank/i.test(row.notes||'');}
function identities(row:any,accounts:any[],statements:any[]){
 if(row.paymentInstrument?.kind==='CREDIT_CARD')return [row.paymentInstrument.accountId];
 const text=row.notes||'',endings=[...text.matchAll(/X{2,}(\d{4})/gi)].map(m=>m[1]);
 if(endings.length){
  const matches=accounts.filter(account=>[account.maskedNumber?.slice(-4),...statements.filter(s=>s.accountId===account.id).flatMap(s=>s.lines.map((line:any)=>line.sourceDetails?.cardLastFour))].some(ending=>endings.includes(ending)));
  if(matches.length)return matches.map(account=>account.id);
 }
 const issuer=cardPaymentIssuerFromNarration(text)||(/sbicards/i.test(text)?'sbi':/au bank credit/i.test(text)?'au':/edge csb/i.test(text)?'csb':/fcpgaxisbank/i.test(text)?'axis':/utkarsh supercard|supercard@utkar/i.test(text)?'utkarsh':/hsbc credit card/i.test(text)?'hsbc':null);
 return issuer?accounts.filter(account=>({sbi:/state bank|sbi/i,au:/au small|au bank/i,csb:/csb/i,axis:/axis/i,utkarsh:/utkarsh/i,hsbc:/hsbc/i,hdfc:/hdfc/i,idfc:/idfc/i}[issuer]).test(account.product?.bank?.name||account.nickname||'')).map(account=>account.id):[];
}
export function proposeCardPayments(accounts:any[],statements:any[],bankRows:any[]){
 const receipts=statements.flatMap(statement=>statement.lines.filter((line:any)=>line.direction==='CREDIT'&&isCardRepayment(line.description)).map((line:any)=>({statement,line,refs:references(line.description)})));
 const proposals:any[]=[],pending:any[]=[];
 for(const row of bankRows){
  if(row.direction==='CREDIT'&&/UPI:PAY:|UPI\/DR\/|IFT-OPT\/IFT\//i.test(row.notes||'')){
   const receiptsForCredit=receipts.filter(receipt=>cents(row.amount)===cents(receipt.line.amount)&&distance(row.timestamp,receipt.line.timestamp)<=3);
   if(receiptsForCredit.length)pending.push({transactionId:row.id,reason:'Bank entry is stored as a credit; verify its source debit/credit direction before linking',candidateCards:[...new Set(receiptsForCredit.map(receipt=>receipt.statement.accountId))]});
  }
  if(row.direction!=='DEBIT'||row.source!=='BANK_STATEMENT'||row.status!=='POSTED'||row.effectiveTag?.automatic||row.effectiveTag?.hasTagOverride&&row.effectiveTag?.category!=='CARD_PAYMENT'||!['UNCLASSIFIED','CARD_PAYMENT'].includes(row.effectiveTag?.category))continue;
  if(statements.some(statement=>statementPaymentIds(statement).includes(row.id)))continue;
  const ids=identities(row,accounts,statements),refs=references(row.notes||'');
  const matches=receipts.filter(receipt=>cents(row.amount)===cents(receipt.line.amount)&&distance(row.timestamp,receipt.line.timestamp)<=3&&(!ids.length||ids.includes(receipt.statement.accountId)));
  const shared=matches.filter(receipt=>[...refs].some(ref=>receipt.refs.has(ref)));
  const candidates=shared.length?shared:bankBillMarker(row)?matches:[];
  const cards=[...new Set(candidates.map(candidate=>candidate.statement.accountId))];
  if(cards.length!==1){if(bankBillMarker(row))pending.push({transactionId:row.id,reason:cards.length?'Ambiguous card receipt matches':'No matching card receipt',candidateCards:cards});continue;}
  const receipt=candidates.find(candidate=>candidate.statement.accountId===cards[0])!;
  const earlier=statements.filter(statement=>statement.accountId===cards[0]&&statement.periodEnd&&day(statement.periodEnd)<day(receipt.line.timestamp)&&distance(statement.periodEnd,receipt.line.timestamp)<=35).sort((a,b)=>String(b.periodEnd).localeCompare(String(a.periodEnd)));
  if(!earlier.length){pending.push({transactionId:row.id,cardAccountId:cards[0],reason:'Payment identified, but the preceding billing statement is missing'});continue;}
  if(earlier.length>1&&day(earlier[0].periodEnd)===day(earlier[1].periodEnd)){pending.push({transactionId:row.id,reason:'Multiple reports have the same billing end date'});continue;}
  proposals.push({transactionId:row.id,statementId:earlier[0].id,cardAccountId:cards[0],repaymentLineId:receipt.line.id,amount:Number(row.amount),paymentDate:day(row.timestamp),receiptDate:day(receipt.line.timestamp),reason:shared.length?'Shared payment reference, exact amount and nearby receipt date':ids.length?'Card identity, exact amount and nearby receipt date':'Unique card repayment receipt, exact amount and nearby bank bill date'});
 }
 // If one receipt could explain several bank debits, none is safe to apply automatically.
 const unique=proposals.filter(proposal=>{
  const others=proposals.filter(other=>other.cardAccountId===proposal.cardAccountId&&other.amount===proposal.amount&&other.receiptDate===proposal.receiptDate);
  if(others.length>1){pending.push({transactionId:proposal.transactionId,reason:'Several bank debits match the same card receipt'});return false;}return true;
 });
 return {proposals:unique,pending,unlinkedStatements:statements.filter(statement=>!statementPaymentIds(statement).length&&!unique.some(proposal=>proposal.statementId===statement.id)).map(statement=>({statementId:statement.id,cardAccountId:statement.accountId,empty:!statement.lines.length,reason:!statement.lines.length?'Zero-activity statement':'No verified bank payment matched to this billing period'}))};
}
