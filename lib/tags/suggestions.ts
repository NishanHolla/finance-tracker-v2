import {normalizeNarration} from './constants';
// Suggestions only: these patterns never alter ledger classifications without confirmation.
const patterns:[RegExp,string,string][]=[
 [/\bsalary\b|\bpayroll\b/,'Salary','INCOME'],[/\bstipend\b|\binternship\b/,'Internship','INCOME'],[/\bdividend\b/,'Dividends','INCOME'],[/\binterest credited\b|\bcredit interest\b|\bint paid\b/,'Interest','INCOME'],
 [/\bswiggy\b|\bzomato\b|bundl\s*technolog/,'Food delivery','SPENDING'],[/\bbigbasket\b|\bblinkit\b|\bzepto\b|\bdmart\b/,'Groceries','SPENDING'],[/\bnetflix\b|\bspotify\b|\bhotstar\b/,'Subscriptions','SPENDING'],[/\bbookmyshow\b|\bpvr\b|\binox\b/,'Entertainment','SPENDING'],[/\buber\b|\bolacabs\b|\brapido\b/,'Transport','SPENDING'],[/\birctc\b|\bindigo\b|\bair india\b/,'Travel','SPENDING'],[/\bairtel\b|\bjio\b|\bbescom\b/,'Utilities','SPENDING'],[/\bpharmeasy\b|\b1mg\b|\bapollo pharmacy\b/,'Health','SPENDING'],[/\bbank charges\b|\bservice charge\b|\bminimum balance charge\b/,'Bank fees','SPENDING'],
 [/\bzerodha\b|\bgroww\b|\bupstox\b/,'Stocks','INVESTMENT'],[/\bmutual fund\b|\bsip purchase\b/,'Mutual funds','INVESTMENT'],[/\bsafegold\b|\baugmont\b/,'Gold','INVESTMENT'],[/\bfd booking\b|\bfixed deposit booking\b/,'Fixed deposits','SAVINGS'],
];
export function narrationSuggestion(description:string,direction:string){
 const narration=normalizeNarration(description);
 for(const [pattern,name,kind] of patterns){
  if(kind==='INCOME'?direction!=='CREDIT':direction!=='DEBIT')continue;
  const match=narration.match(pattern);if(match)return {name,kind,phrase:match[0],reason:`Narration contains “${match[0]}”. Confirm the purpose before applying.`};
 }
 return null;
}
// Keep a literal, contiguous name fragment; never invent a fuzzy matching rule.
export function suggestedPhrase(description:string){
 const narration=normalizeNarration(description);
 const candidates=[...narration.matchAll(/\b[a-z]{2,}(?:[ &.']+[a-z]{2,})*\b/g)]
  .map(match=>match[0].replace(/^(?:(?:upi|neft|imps|rtgs|ach|nach|ecs|cr|dr|credit|debit|transfer|payment|paid|received|from|to|by|salary|payroll)\b[ &.']*)+/,'').replace(/(?:[ &.']+)?\b(?:ref|reference|utr|txn|transaction|online|payment)$/, '').trim())
  .filter(part=>part.length>=3&&!/^(?:upi|neft|imps|rtgs|ach|nach|ecs|cr|dr|credit|debit|transfer|payment|ref|reference|utr|txn|online)$/.test(part));
 candidates.sort((a,b)=>Number(b.includes(' '))-Number(a.includes(' '))||b.length-a.length);
 return candidates[0]?.slice(0,100).trim()||'';
}
export function phraseHasChangingReference(phrase:string){return /\d{4,}|\b\d{1,2}[-/]\d{1,2}\b/.test(phrase);}
