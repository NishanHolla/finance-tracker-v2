import {normalizeNarration} from './constants';
// Suggestions only: these patterns never alter ledger classifications without confirmation.
const patterns:[RegExp,string,string][]=[
 [/\bsalary\b|\bpayroll\b/,'Salary','INCOME'],[/\bstipend\b|\binternship\b/,'Internship','INCOME'],[/\bdividend\b/,'Dividends','INCOME'],[/\binterest credited\b|\bcredit interest\b|\bint paid\b/,'Interest','INCOME'],
 [/\bswiggy\b|\bzomato\b/,'Food delivery','SPENDING'],[/\bbigbasket\b|\bblinkit\b|\bzepto\b|\bdmart\b/,'Groceries','SPENDING'],[/\bnetflix\b|\bspotify\b|\bhotstar\b/,'Subscriptions','SPENDING'],[/\bbookmyshow\b|\bpvr\b|\binox\b/,'Entertainment','SPENDING'],[/\buber\b|\bolacabs\b|\brapido\b/,'Transport','SPENDING'],[/\birctc\b|\bindigo\b|\bair india\b/,'Travel','SPENDING'],[/\bairtel\b|\bjio\b|\bbescom\b/,'Utilities','SPENDING'],[/\bpharmeasy\b|\b1mg\b|\bapollo pharmacy\b/,'Health','SPENDING'],[/\bbank charges\b|\bservice charge\b|\bminimum balance charge\b/,'Bank fees','SPENDING'],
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
export function suggestedPhrase(description:string){
 return normalizeNarration(description).split(/[\/|]/).map(part=>part.trim()).find(part=>part.length>=3&&/[a-z]{3}/.test(part)&&! /^(upi|neft|imps|rtgs|transfer|payment|credit|debit)$/.test(part))?.slice(0,100)||normalizeNarration(description).slice(0,100);
}
