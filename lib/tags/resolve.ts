import {resolveSpendingChannel,orderedChannelRules} from '../channels/resolve';
import {kindCategory,normalizeNarration,tagAcceptsDirection} from './constants';
import {cardPaymentIssuerFromNarration} from './card-payment-ifsc';
import {automaticTag} from './defaults';
const legacyNames:Record<string,string>={TAX:'Tax',CARD_PAYMENT:'Card bills',LOAN_PRINCIPAL:'Loan repayments'};
export function protectedCategory(row:any):string|null {
 if(row.transferGroup||/^(transfer|repayment)_/.test(row.referenceId||''))return 'TRANSFER';
 if(/^emi_/.test(row.referenceId||''))return 'LOAN_PRINCIPAL';
 return null;
}
export function orderedRules(rules:any[]) {
 return [...rules].filter(r=>r.enabled).sort((a,b)=>b.normalizedPhrase.length-a.normalizedPhrase.length || Number(b.direction!=='BOTH')-Number(a.direction!=='BOTH') || +new Date(b.updatedAt)-+new Date(a.updatedAt) || b.id-a.id);
}
export function matchingRule(row:any,rules:any[]) {
 const narration=normalizeNarration(row.notes||'');
 return rules.find(r=>(r.direction==='BOTH'||r.direction===row.direction)&&tagAcceptsDirection(r.tag.kind,row.direction)&&narration.includes(r.normalizedPhrase));
}
function hasCardPaymentNarration(narration:string) {
 return /\bcredit[-\s]*card\s*(?:bill|payment|repayment)\b|\bcc\s*(?:bill|payment)\b|\bcard\s*bill\b|\bcheq\b.*\bcredit[-\s]*card\b/i.test(narration.normalize('NFKC'));
}
export function resolveTag(row:any,rules:any[]) {
 const protectedFlow=protectedCategory(row);
 const selection=row.tagSelection;
 const rule=selection?null:matchingRule(row,rules);
 let inferred=!selection&&!rule&&(!row.auditLabel?.category||row.auditLabel.category==='UNCLASSIFIED')?(row.automation||automaticTag(String(row.notes||row.description||''),row.direction,row.reviewSource==='CREDIT_CARD'||row.statementId?'CARD':'BANK')):null;
 // A known corporate alias follows an already-confirmed broad brand preference.
 if(!inferred&&!selection&&!rule&&(!row.auditLabel?.category||row.auditLabel.category==='UNCLASSIFIED')&&row.direction==='DEBIT'&&/bundltechnologies/.test(String(row.notes||row.description||'').toLowerCase().replace(/[^a-z]/g,''))){
  const preference=rules.find(r=>r.enabled&&r.normalizedPhrase==='swiggy'&&['DEBIT','BOTH'].includes(r.direction)&&r.tag.kind==='SPENDING');
  if(preference)inferred={kind:preference.tag.kind,name:preference.tag.name,reason:'Swiggy corporate alias follows your confirmed Swiggy category'};
 }
 const defaultTag=inferred?{id:null,name:inferred.name,kind:inferred.kind,color:'#64748b'}:null;
 const tag=selection?.tag||rule?.tag||defaultTag||null;
 const inferCardPayment=row.direction==='DEBIT'&&!selection&&!rule&&!protectedFlow&&(!row.auditLabel?.category||row.auditLabel.category==='UNCLASSIFIED');
 const routeIssuer=inferCardPayment?cardPaymentIssuerFromNarration(String(row.notes||'')):null;
 const ifscIssuer=routeIssuer&&(!['hdfc','idfc'].includes(routeIssuer)||/credit.?card|ccpay|\bcard\b|\b\d{16}\b|X{12}\d{4}|\.cc@/i.test(String(row.notes||'')))?routeIssuer:null;
 const cardPaymentNarration=inferCardPayment&&hasCardPaymentNarration(String(row.notes||''));
 const source=selection?(tag?'TRANSACTION':'UNMARKED_EXCEPTION'):rule?'NARRATION':ifscIssuer?'IFSC':cardPaymentNarration?'CARD_NARRATION':inferred?'AUTOMATIC':row.auditLabel?.category&&row.auditLabel.category!=='UNCLASSIFIED'?'LEGACY':'UNMARKED';
 let category=ifscIssuer||cardPaymentNarration?'CARD_PAYMENT':selection&&!tag?'UNCLASSIFIED':tag?kindCategory(tag.kind,row.direction):row.auditLabel?.category||'UNCLASSIFIED';
 if(tag?.kind==='SPENDING'&&row.direction==='DEBIT'){category=({Tax:'TAX','Card bills':'CARD_PAYMENT','Loan repayments':'LOAN_PRINCIPAL'} as Record<string,string>)[tag.name]||category;}
 if(protectedFlow)category=protectedFlow;
 const legacyName=selection&&!tag?null:row.auditLabel?.spendingCategory||legacyNames[category]||row.merchant?.category?.name||null;
 const tagName=row.transferGroup&&!selection&&!rule?'Own-account transfer':tag?.name||(!tag&&['LEGACY','IFSC','CARD_NARRATION'].includes(source)?legacyName:null);
 const spendingName=['EXPENSE','REFUND','TAX','CARD_PAYMENT','LOAN_PRINCIPAL'].includes(category)?tagName||legacyNames[category]||null:null;
 const spendingFlow=(row.direction==='DEBIT'&&!['TRANSFER','SAVINGS','INVESTMENT','IGNORE'].includes(category))||(row.direction==='CREDIT'&&category==='REFUND');
 return {category,tagKind:tag?.kind??null,spendingCategory:spendingFlow?spendingName||'Unmarked spending':null,tagId:tag?.id??null,tagName,tagColor:tag?.color||'#94a3b8',tagSource:source,tagRuleId:rule?.id??null,tagRulePhrase:rule?.phrase??null,hasTagOverride:Boolean(selection),automatic:Boolean(protectedFlow),automaticReason:inferred?.reason||null,eventType:inferred?.eventType||null,
  isUnmarkedSpending:row.direction==='DEBIT'&&!['TRANSFER','SAVINGS','INVESTMENT','IGNORE'].includes(category)&&!spendingName,
 };
}
export function applyResolvedTags(rows:any[],rules:any[],channelRules:any[]=[]) {
 const sorted=orderedRules(rules),sortedChannels=orderedChannelRules(channelRules);
 return rows.map(row=>{const effectiveTag=resolveTag(row,sorted);return {...row,effectiveTag,effectiveChannel:resolveSpendingChannel({...row,effectiveTag},sortedChannels,true)};});
}
// Cash outflows, rather than itemized consumption. Card bills and loan payments are included once.
export function cashSpending(row:any) {
 const category=protectedCategory(row)||row.effectiveTag?.category||row.category||row.auditLabel?.category||'UNCLASSIFIED';
 const amount=Number(row.amount);
 if(row.direction==='CREDIT')return category==='REFUND'?-amount:0;
 return ['TRANSFER','SAVINGS','INVESTMENT','IGNORE'].includes(category)?0:amount;
}
