'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {workspaceFetch} from '@/lib/workspaces/client';
import {MAIN_CATEGORIES,tagAcceptsDirection} from '@/lib/tags/constants';
import {tagsChanged} from './TagsProvider';
import DirectionBadge from './DirectionBadge';
import NarrationPhraseHint from './NarrationPhraseHint';
const button='rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:opacity-50';
export default function ImportTagSuggestions({source='ALL',accountId,onClose}:{source?:string;accountId?:number;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),skipped=useRef<string[]>([]);
 const [data,setData]=useState<any>({tags:[],groups:[],remainingGroups:0,totalEntries:0}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[tagId,setTagId]=useState(''),[phrase,setPhrase]=useState(''),[preview,setPreview]=useState<any>(null),[notice,setNotice]=useState('');
 const [sortByAmount,setSortByAmount]=useState(true);
 const group=data.groups[0],previewKey=JSON.stringify([group?.key,tagId,phrase]);
 const controller=useRef<AbortController|null>(null);
 const load=useCallback(async()=>{
  controller.current?.abort();const request=new AbortController();controller.current=request;setLoading(true);
  try{const response=await workspaceFetch('/api/v1/narration-review',{method:'POST',signal:request.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({source,accountId,skipKeys:skipped.current,sortByAmount})});const result=await response.json();if(!response.ok)throw new Error(result.error);if(!request.signal.aborted){setData(result);setError('');}}
  catch(e){if(!request.signal.aborted)setError(e instanceof Error?e.message:'Could not load pending narrations. Your imported data is saved.');}
  finally{if(!request.signal.aborted)setLoading(false);}
 },[source,accountId,sortByAmount]);
 useEffect(()=>{if(!dialog.current?.open)dialog.current?.showModal();void load();return()=>controller.current?.abort();},[load]);
 useEffect(()=>{setTagId(String(group?.tagId||''));setPhrase(group?.phrase||'');setPreview(null);},[group?.key]);
 async function act(action:string){
  setBusy(true);setError('');
  try{const response=await workspaceFetch('/api/v1/narration-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,source,accountId,groupKey:group.key,tagId:Number(tagId),phrase})});const result=await response.json();if(!response.ok)throw new Error(result.error);
   if(action==='preview')setPreview({...result,key:previewKey});
   else{tagsChanged();setNotice(action==='rule'?'Narration rule saved for matching past and future bank and card entries.':`Classified ${result.count} eligible entries. Larger groups may have more entries to review.`);await load();}
  }catch(e){setError(e instanceof Error?e.message:'Could not complete narration review.');}finally{setBusy(false);}
 }
 function skip(){
  skipped.current.push(group.key);
  if(data.groups.length>1||data.remainingGroups<=1)setData((current:any)=>({...current,groups:current.groups.slice(1),remainingGroups:Math.max(0,current.remainingGroups-1)}));
  else void load();
 }
 const valid=Boolean(tagId&&data.tags.some((tag:any)=>String(tag.id)===tagId));
 return <dialog ref={dialog} onCancel={event=>{if(busy)event.preventDefault();else onClose();}} aria-labelledby="suggestions-title" className="m-auto max-h-[90vh] w-[min(96vw,800px)] overflow-y-auto rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/60">
  <div className="flex items-start justify-between gap-4"><div><h2 id="suggestions-title" className="text-xl font-bold">Review unclassified narrations</h2><p className="mt-2 text-sm text-gray-500">Saved bank entries and separate card entries stay in this queue until classified. Individual choices and protected transfers are preserved.</p></div><button type="button" disabled={busy} onClick={onClose} aria-label="Close narration review" className={button}>✕</button></div>
  {error&&<div role="alert" className="mt-4 space-y-2 text-sm text-red-700"><p>{error}</p><button type="button" disabled={busy||loading} onClick={()=>void load()} className={button}>Retry review</button></div>}
  {notice&&<p role="status" className="mt-3 text-sm text-green-700">{notice}</p>}
  <label className="mt-4 inline-flex items-center gap-2 text-sm">Pending order<select aria-label="Sort pending narration groups" value={sortByAmount?'amount':'suggested'} onChange={event=>setSortByAmount(event.target.value==='amount')} className="rounded-lg border border-gray-300 bg-white px-3 py-2"><option value="amount">Largest amount first</option><option value="suggested">Suggested groups first</option></select></label>
  {loading?<p role="status" className="py-8">Finding pending narrations…</p>:group?<div className="mt-5 space-y-4">
   <div><DirectionBadge direction={group.direction} card={group.source==='CREDIT_CARD'}/></div><p className="text-sm font-medium">{data.remainingGroups} narration groups left · {group.count} {group.direction.toLowerCase()} entries · ₹{group.amount.toLocaleString('en-IN')} · {group.source==='BANK'?'Bank ledger':'Separate card detail'}</p>
   <p className="rounded-lg bg-blue-50 p-3 text-sm">{group.reason} Suggestions need your confirmation.</p>
   <div className="max-h-48 space-y-2 overflow-auto rounded-lg border border-gray-200 p-3">{group.transactions.map((row:any)=><p key={row.id} className="break-words text-xs"><DirectionBadge direction={row.direction||group.direction} card={group.source==='CREDIT_CARD'}/> {row.date} · {group.direction==='DEBIT'?'−':'+'}₹{row.amount.toLocaleString('en-IN')} · {row.account} · {row.description}</p>)}{group.count>group.transactions.length&&<p className="text-xs text-gray-500">Showing {group.transactions.length} examples; applying this group includes its other eligible entries.</p>}</div>
   <label className="block text-sm">Category / subcategory<select aria-label="Suggested transaction classification" disabled={busy||!data.tags.length} value={tagId} onChange={event=>{setTagId(event.target.value);setPreview(null);}} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2"><option value="">Choose a classification</option>{Object.entries(MAIN_CATEGORIES).filter(([kind])=>tagAcceptsDirection(kind,group.direction)).map(([kind,label])=><optgroup key={kind} label={label}>{data.tags.filter((tag:any)=>tag.kind===kind).map((tag:any)=><option key={tag.id} value={tag.id}>{tag.name}</option>)}</optgroup>)}</select></label>
   <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!valid} onClick={()=>void act('assign')} className={button}>Apply to these {group.count} entries only</button><button type="button" disabled={busy} onClick={skip} className={button}>Skip until next review</button></div>
   <div className="space-y-3 rounded-lg border border-gray-200 p-4"><h3 className="text-sm font-semibold">Or remember this narration for future imports</h3><label className="block text-sm">Contains phrase (case and extra spaces ignored)<input aria-label="Review narration phrase" disabled={busy} value={phrase} onChange={event=>{setPhrase(event.target.value);setPreview(null);}} minLength={3} maxLength={300} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white p-2"/></label><NarrationPhraseHint phrase={phrase} matches={preview?.key===previewKey?preview.matches:undefined} onUse={value=>{setPhrase(value);setPreview(null);}}/><button type="button" disabled={busy||!valid||phrase.trim().length<3} onClick={()=>void act('preview')} className={button}>Preview narration rule</button>{preview?.key===previewKey&&<div className="space-y-3"><p className="text-xs text-gray-500">{preview.sources.BANK} bank matches · {preview.sources.CREDIT_CARD} card-detail matches · {preview.affected} affected · {preview.overrides} individual choices preserved · {preview.protected} protected transfers. Saved rules apply throughout this workspace, beyond the selected account.</p>{preview.examples.map((row:any)=><p key={row.id} className="break-words text-xs"><DirectionBadge direction={row.direction||group.direction} card={row.source==='CREDIT_CARD'}/> {row.date} · {row.source==='BANK'?'Bank':'Card'} · {row.description}</p>)}<button type="button" disabled={busy} onClick={()=>void act('rule')} className="rounded-lg bg-blue-700 px-4 py-2 text-sm text-white disabled:opacity-50">Confirm and save narration rule</button></div>}</div>
  </div>:!error&&<p className="py-8 text-sm text-gray-600">{skipped.current.length?'All remaining groups were skipped for this review. They will appear again when you return.':'No unclassified narrations remain in this selection.'}</p>}
  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-4"><button type="button" disabled={busy} onClick={onClose} className={button}>Finish later — keep pending narrations</button><Link href="/?tab=tags#narration-review" onClick={event=>{if(busy)event.preventDefault();else onClose();}} className="text-sm text-blue-700 underline">Resume anytime in Tags &amp; rules → Narration review</Link></div>
 </dialog>;
}
