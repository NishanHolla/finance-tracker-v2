'use client';
import {cardDateNote} from '@/lib/parsers/credit-card-date-policy';
import DirectionBadge from './DirectionBadge';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {workspaceFetch} from '@/lib/workspaces/client';
import {MAIN_CATEGORIES,tagAcceptsDirection} from '@/lib/tags/constants';
import {suggestedPhrase,narrationSuggestion} from '@/lib/tags/suggestions';
import {tagsChanged,useTags} from './TagsProvider';
import TransactionNoteEditor from './TransactionNoteEditor';
const field='rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';
const button=field+' disabled:opacity-50';
const rupees=(n:number)=>'₹'+n.toLocaleString('en-IN',{maximumFractionDigits:2});
export function LineClassification({line,onSaved}:{line:any;onSaved:()=>Promise<void>}){
 const {tags}=useTags();
 const [tagId,setTagId]=useState(String(line.tagId||'')),[scope,setScope]=useState('LINE'),[phrase,setPhrase]=useState(()=>narrationSuggestion(line.description,line.direction)?.phrase||suggestedPhrase(line.description)),[preview,setPreview]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const key=JSON.stringify([tagId,scope,phrase]);
 async function act(action:string){setBusy(true);setError('');try{const response=await workspaceFetch('/api/v1/card-statements/lines/'+line.id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,tagId:Number(tagId),scope,phrase})});const data=await response.json();if(!response.ok)throw new Error(data.error);if(action==='preview')setPreview({...data,key});else{tagsChanged();await onSaved();}}catch(e){setError(e instanceof Error?e.message:'Could not classify card entry.');}finally{setBusy(false);}}
 return <div className="min-w-[230px] space-y-2">
  <DirectionBadge direction={line.direction} card/>
  <p title={line.automaticReason||''} className="text-xs text-gray-500">{line.tagName||(line.automatic?'Card repayment':line.direction==='CREDIT'?'Unreviewed credit':'Unmarked spending')}{line.tagSource==='NARRATION'?' · Narration rule':line.tagSource==='AUTOMATIC'?' · Automatic':line.hasTagOverride?' · Individual choice':''}</p>
  <select aria-label="Card entry category" disabled={busy} value={tagId} onChange={event=>{setTagId(event.target.value);setPreview(null);}} className={field+' w-full'}>
   <option value="">Choose classification</option>
   {Object.entries(MAIN_CATEGORIES).filter(([kind])=>tagAcceptsDirection(kind,line.direction)).map(([kind,label])=><optgroup key={kind} label={label}>{tags.filter(tag=>tag.kind===kind).map(tag=><option key={tag.id} value={tag.id}>{tag.name}</option>)}</optgroup>)}
  </select>
  <select aria-label="Card classification scope" disabled={busy} value={scope} onChange={event=>{setScope(event.target.value);setPreview(null);}} className={field+' w-full'}>
   <option value="LINE">Only this card entry</option>
   <option value="NARRATION">Matching narrations, now and in future</option>
  </select>
  {scope==='NARRATION'&&(
   <>
    <input aria-label="Card narration rule phrase" value={phrase} maxLength={300} onChange={event=>{setPhrase(event.target.value);setPreview(null);}} className={field+' w-full'}/>
    <p className="text-xs text-gray-500">Literal contains, ignoring case and extra spaces. Saved rules apply to bank and card narrations in this workspace.</p>
    <button type="button" disabled={busy||!tagId||phrase.trim().length<3} onClick={()=>void act('preview')} className={button}>Preview card matches</button>
    {preview?.key===key&&<p className="text-xs text-gray-500">{preview.matches} card matches · {preview.affected} affected · {preview.exceptions} other individual choices preserved. Bank matches may also follow the saved rule.</p>}
   </>
  )}
  <div className="flex flex-wrap gap-2">
   <button type="button" disabled={busy||!tagId||(scope==='NARRATION'&&preview?.key!==key)} onClick={()=>void act('save')} className="rounded-lg bg-blue-700 px-3 py-2 text-xs text-white disabled:opacity-50">{busy?'Working…':scope==='NARRATION'?'Save narration rule':'Save category'}</button>
   {line.hasTagOverride&&<button type="button" disabled={busy} onClick={()=>void act('inherit')} className={button}>Use rules</button>}
  </div>
  <div className="border-t border-gray-200 pt-2"><p className="mb-1 text-xs font-medium text-gray-700">Your description or note</p><TransactionNoteEditor id={line.id} source="CARD" note={line.userNote} onSaved={onSaved}/></div>
  {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
 </div>;
}
function StatementDetail({statement,bills,onSaved}:{statement:any;bills:any[];onSaved:()=>Promise<void>}){
 const [billIds,setBillIds]=useState<number[]>(statement.paymentIds|| (statement.billTransactionId?[statement.billTransactionId]:[])),[busy,setBusy]=useState(false),[error,setError]=useState(''),[page,setPage]=useState(0);
 const allocation=statement.allocation?.cardBreakdown;
 async function link(){setBusy(true);setError('');try{const response=await workspaceFetch('/api/v1/card-statements',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({statementId:statement.id,billTransactionIds:billIds})});const data=await response.json();if(!response.ok)throw new Error(data.error);await onSaved();}catch(e){setError(e instanceof Error?e.message:'Could not link bill.');}finally{setBusy(false);}}
 return <div className="mt-4 space-y-4 border-t border-gray-200 pt-4"><p className="text-xs leading-relaxed text-gray-500">Link the bank payments that settled this statement, including instalments. Each payment can enrich one statement. Categories are allocated across all linked payments, so detail is never counted twice. Refunds use a Spending subcategory; repayments use Transfers. Unreviewed credits are excluded from the itemised breakdown until classified. Card income/investment tags do not create bank income or investments.</p><fieldset className="space-y-2"><legend className="text-sm font-medium">Bank payments that settled this statement</legend><div className="max-h-64 space-y-2 overflow-auto rounded-lg border border-gray-200 p-3">{bills.filter(bill=>(!bill.cardAccountId||bill.cardAccountId===statement.accountId)&&(!bill.linkedStatementId||bill.linkedStatementId===statement.id)).map(bill=><label key={bill.id} className="flex items-start gap-2 text-xs"><input type="checkbox" disabled={busy} checked={billIds.includes(bill.id)} onChange={event=>setBillIds(event.target.checked?[...billIds,bill.id]:billIds.filter(id=>id!==bill.id))}/><span>{bill.date} · {rupees(bill.amount)} · {bill.account}<span className="block text-gray-500">{bill.description}</span></span></label>)}</div><button type="button" disabled={busy} onClick={()=>void link()} className={button}>{busy?'Saving…':`Save ${billIds.length} linked payment(s)`}</button></fieldset>{!bills.length&&<p className="text-xs text-amber-900">No eligible bank bills yet. Tag a bank debit as Spending → Card bills, then refresh here.</p>}{statement.linkInactive&&<p role="alert" className="text-xs text-amber-900">The linked bank transaction is no longer an eligible Card bills debit. Its enrichment is inactive. Unlink it or correct its classification.</p>}{allocation&&<div className="rounded-lg bg-blue-50 p-3 text-sm text-gray-700"><p><b>{rupees(allocation.covered)}</b> with statement detail · <b>{rupees(allocation.unitemised)}</b> left as unitemised card spending.</p>{allocation.scaled&&<p className="mt-2 text-xs">The payment is smaller than statement net spending. Categories are allocated proportionally to the bank payment; the original statement amounts stay unchanged.</p>}{allocation.unreviewedCredits>0&&<p className="mt-2 text-xs">{allocation.unreviewedCredits} credit entries need review: choose a Spending subcategory for refunds, or Transfers for repayments.</p>}<p className="mt-2 text-xs">Insights uses the bank payment date and total. Card purchase dates remain visible below.</p></div>}{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}</div>;
}
export default function CardStatementsPanel(){
 const [data,setData]=useState<any>({statements:[],bills:[]}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[open,setOpen]=useState<string|null>(null);
 async function load(){setError('');try{const response=await workspaceFetch('/api/v1/card-statements');const result=await response.json();if(!response.ok)throw new Error(result.error);setData(result);}catch(e){setError(e instanceof Error?e.message:'Could not load card statements.');}finally{setLoading(false);}}
 useEffect(()=>{setOpen(new URLSearchParams(window.location.search).get('cardStatementId'));void load();},[]);
 return <section className="space-y-4 rounded-xl border border-gray-200 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-semibold">Credit-card bill detail</h3><p className="mt-1 text-sm text-gray-500">Separate card entries enrich bank bills. Missing statements stay as ordinary card spending.</p></div><div className="flex flex-wrap gap-2"><Link href="/?tab=tags#reconciliation" className={button}>Review reconciliation</Link><button type="button" onClick={()=>void load()} className={button}>Refresh card detail</button><Link href="/statement-parser?type=credit-card" className={button}>Upload card statement</Link></div></div>{loading&&<p role="status" className="text-sm text-gray-500">Loading card detail…</p>}{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{!loading&&!error&&!data.statements.length&&<p className="text-sm text-gray-500">No parsed card statements yet. Choose Credit-card statement in the upload page. You can upload only the statements you have.</p>}{data.statements.map((statement:any)=><article key={statement.id} className="rounded-lg border border-gray-200 p-4"><button type="button" aria-expanded={open===statement.id} onClick={()=>setOpen(open===statement.id?null:statement.id)} className="flex w-full flex-wrap items-center justify-between gap-3 text-left"><span><b>{statement.name}</b><span className="mt-1 block text-xs text-gray-500">{statement.accountName} · {statement.lines.length} separate entries · {statement.paymentIds?.length?`${statement.paymentIds.length} bank payment(s) linked`:statement.billTransactionId?'Bank bill linked':'Not linked to a bank bill'}</span></span><span className="text-sm text-blue-700">{open===statement.id?'Close detail':'Review & link bill'}</span></button>{open===statement.id&&<StatementDetail key={`${statement.id}:${statement.paymentIds?.join(',')||statement.billTransactionId}`} statement={statement} bills={data.bills} onSaved={load}/>}</article>)}</section>;
}
