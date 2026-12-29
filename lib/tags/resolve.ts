import {resolveSpendingChannel,orderedChannelRules} from '../channels/resolve';
import {kindCategory,normalizeNarration,tagAcceptsDirection} from './constants';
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
export function resolveTag(row:any,rules:any[]) {
 const protectedFlow=protectedCategory(row);
 const selection=row.tagSelection;
 const rule=selection?null:matchingRule(row,rules);
 const tag=selection?.tag||rule?.tag||null;
 const source=selection?(tag?'TRANSACTION':'UNMARKED_EXCEPTION'):rule?'NARRATION':row.auditLabel?.category&&row.auditLabel.category!=='UNCLASSIFIED'?'LEGACY':'UNMARKED';
 let category=selection&&!tag?'UNCLASSIFIED':tag?kindCategory(tag.kind,row.direction):row.auditLabel?.category||'UNCLASSIFIED';
 if(tag?.kind==='SPENDING'&&row.direction==='DEBIT'){category=({Tax:'TAX','Card bills':'CARD_PAYMENT','Loan repayments':'LOAN_PRINCIPAL'} as Record<string,string>)[tag.name]||category;}
 if(protectedFlow)category=protectedFlow;
 const legacyName=selection&&!tag?null:row.auditLabel?.spendingCategory||legacyNames[category]||row.merchant?.category?.name||null;
 const tagName=tag?.name||(!tag&&source==='LEGACY'?legacyName:null);
 const spendingName=['EXPENSE','REFUND','TAX','CARD_PAYMENT','LOAN_PRINCIPAL'].includes(category)?tagName||legacyNames[category]||null:null;
 const spendingFlow=(row.direction==='DEBIT'&&!['TRANSFER','SAVINGS','INVESTMENT','IGNORE'].includes(category))||(row.direction==='CREDIT'&&category==='REFUND');
 return {category,tagKind:tag?.kind??null,spendingCategory:spendingFlow?spendingName||'Unmarked spending':null,tagId:tag?.id??null,tagName,tagColor:tag?.color||'#94a3b8',tagSource:source,tagRuleId:rule?.id??null,tagRulePhrase:rule?.phrase??null,hasTagOverride:Boolean(selection),automatic:Boolean(protectedFlow),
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
