'use client';
import {useEffect,useRef,useState} from 'react';
import SpendingChannelPicker from './SpendingChannelPicker';
import TransactionInstrument from './TransactionInstrument';
import Link from 'next/link';
import {workspaceFetch} from '@/lib/workspaces/client';
import {MAIN_CATEGORIES,TAG_KINDS,tagAcceptsDirection} from '@/lib/tags/constants';
import {tagsChanged,useTags} from './TagsProvider';
import {narrationSuggestion,suggestedPhrase} from '@/lib/tags/suggestions';
import DirectionBadge from './DirectionBadge';
import NarrationPhraseHint from './NarrationPhraseHint';
import TransactionNoteEditor from './TransactionNoteEditor';
const input='w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';
const button='rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 disabled:opacity-50';
const sourceNames:Record<string,string>={TRANSACTION:'This transaction',NARRATION:'Narration rule',AUTOMATIC:'Automatic classification',IFSC:'Credit-card IFSC match',CARD_NARRATION:'Card-payment narration',UNMARKED_EXCEPTION:'Unmarked exception',LEGACY:'Earlier classification',UNMARKED:'Unmarked'};
function TagDialog({row,onClose,onSaved}:{row:any;onClose:()=>void;onSaved:()=>void|Promise<void>}){
 const {tags,error:catalogError}=useTags();
 const dialog=useRef<HTMLDialogElement>(null);
 const [tagId,setTagId]=useState(String(row.tagId||tags.find(t=>t.name===row.tagName||t.name===row.spendingCategory)?.id||''));
 const [scope,setScope]=useState('TRANSACTION'),[phrase,setPhrase]=useState(()=>narrationSuggestion(row.description||row.notes||'',row.direction)?.phrase||suggestedPhrase(row.description||row.notes||'')),[direction,setDirection]=useState(row.direction);
 const [name,setName]=useState(''),[kind,setKind]=useState(row.direction==='CREDIT'?'INCOME':'SPENDING'),[color,setColor]=useState('#6366f1');
 const [preview,setPreview]=useState<any>(null),[previewError,setPreviewError]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{dialog.current?.showModal();},[]);
 const [category,setCategory]=useState(()=>tags.find(t=>String(t.id)===tagId)?.kind||(row.direction==='CREDIT'?'INCOME':'SPENDING'));
 const selected=tags.find(t=>String(t.id)===tagId),isNew=tagId==='NEW';
 const previewKey=JSON.stringify({phrase,direction,tagId,name,kind,transactionId:row.id,selectedVersion:selected?.updatedAt});
 useEffect(()=>{
  setPreview(null);setPreviewError('');
  if(scope!=='NARRATION'||!phrase.trim()||(!selected&&!isNew))return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{try{const r=await workspaceFetch('/api/v1/tags/preview',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({phrase,direction,transactionId:row.id,...(selected?{tagId:selected.id}:{tagName:name,kind})})});const d=await r.json();if(!r.ok)throw new Error(d.error);if(!controller.signal.aborted)setPreview({...d,key:previewKey});}catch(e){if(!controller.signal.aborted)setPreviewError(e instanceof Error?e.message:'Could not preview rule');}},300);
  return()=>{controller.abort();clearTimeout(timer);};
 },[scope,previewKey]);
 async function save(action='assign'){
  setBusy(true);setError('');try{
   const body={action,transactionId:row.id,scope,phrase,direction,...(isNew?{newTag:{name,kind,color}}:{tagId:Number(tagId)})};
   const r=await workspaceFetch('/api/v1/tags',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error);tagsChanged();await onSaved();onClose();
  }catch(e){setError(e instanceof Error?e.message:'Could not save tag');}finally{setBusy(false);}
 }
 return <dialog ref={dialog} onCancel={onClose} className="m-auto max-h-[90vh] w-[min(94vw,680px)] overflow-y-auto rounded-xl border border-gray-200 bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/50" aria-labelledby="tag-dialog-title">
  <div className="flex items-start justify-between gap-3"><div><h2 id="tag-dialog-title" className="text-xl font-semibold">Tag this entry</h2><p className="mt-1 text-sm text-gray-500">{String(row.date||row.txn_ts||'').slice(0,10)} · {row.direction} · ₹{Number(row.amount).toLocaleString('en-IN')}</p></div><button type="button" onClick={onClose} disabled={busy} aria-label="Close tag editor" className={button}>✕</button></div>
  <p className="my-4 break-words rounded-lg bg-gray-50 p-3 text-sm">{row.description||row.notes||'No narration supplied'}</p>
  <div className="my-4 rounded-lg border border-gray-200 p-3"><p className="mb-1 text-sm font-medium">Your description or note</p><p className="mb-2 text-xs text-gray-500">Optional and separate from the imported narration.</p><TransactionNoteEditor id={row.id} source="BANK" note={row.userNote} onSaved={onSaved}/></div>
  {catalogError&&<p className="mb-3 text-sm text-red-700">{catalogError}</p>}
  <div className="my-4 rounded-lg border border-gray-200 p-3"><p className="mb-2 text-sm font-medium">Payment channel (independent of category)</p><SpendingChannelPicker row={row} onSaved={onSaved}/></div>
  <TransactionInstrument row={row} onSaved={onSaved}/>
  <DirectionBadge direction={row.direction}/><form onSubmit={e=>{e.preventDefault();void save();}} className="space-y-4">
   <label className="block text-sm font-medium">Main category<select aria-label="Main category" value={category} onChange={e=>{setCategory(e.target.value);setTagId('');}} className={input+' mt-1'}>{Object.entries(MAIN_CATEGORIES).filter(([k])=>tagAcceptsDirection(k,row.direction)).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
   <label className="block text-sm font-medium">Subcategory<select aria-label="Financial tag" required value={tagId} onChange={e=>setTagId(e.target.value)} className={input+' mt-1'}><option value="">Choose a subcategory</option>{tags.filter(t=>t.kind===category&&tagAcceptsDirection(t.kind,row.direction)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
   <p className="text-xs text-gray-500">Income from asset sales records proceeds, not taxable profit. Spending credits are refunds. Savings and investment credits are withdrawals or redemptions, not new income. Transfers are excluded from all four chart lines; classify them carefully.</p>
   <fieldset><legend className="mb-2 text-sm font-medium">Apply to</legend><div className="grid gap-2 sm:grid-cols-2">{[['TRANSACTION','Only this transaction'],['NARRATION','Matching narrations, now and in future']].map(([value,label])=><label key={value} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${scope===value?'border-blue-400 bg-blue-50':'border-gray-200'}`}><input type="radio" name="tag-scope" value={value} checked={scope===value} onChange={()=>setScope(value)}/>{label}</label>)}</div></fieldset>
   {scope==='NARRATION'&&<div className="space-y-3 rounded-lg bg-gray-50 p-4"><label className="block text-sm font-medium">Narration contains<input aria-label="Narration phrase" required minLength={3} maxLength={300} value={phrase} onChange={e=>setPhrase(e.target.value)} placeholder="Betterworld Technology" className={input+' mt-1'}/></label><NarrationPhraseHint phrase={phrase} matches={preview?.key===previewKey?preview.matches:undefined} onUse={value=>setPhrase(value)}/><label className="block text-sm">Direction<select aria-label="Narration rule direction" value={direction} onChange={e=>setDirection(e.target.value)} className={input+' mt-1'}><option value="DEBIT">Debits only</option><option value="CREDIT">Credits only</option><option value="BOTH">Both directions (where the tag applies)</option></select></label><p className="text-xs leading-relaxed text-gray-500">Matches anywhere in a narration, ignoring case and repeated spaces. Use a stable phrase such as the employer or merchant name, rather than a changing payment reference. This entry will follow the rule; other transaction-specific tags stay unchanged.</p>{previewError?<p role="alert" className="text-sm text-red-700">{previewError}</p>:preview&&preview.key===previewKey?<div className="space-y-2"><p className="text-sm font-medium">{preview.matches} existing bank matches · {preview.affected} will use this rule</p><p className="text-xs text-gray-500">{preview.overrides} individual exceptions preserved · {preview.protected} protected transfers · {preview.otherRules} won by a more specific rule</p>{preview.examples.map((r:any)=><div key={r.id} className="rounded border border-gray-200 bg-white p-2 text-xs"><b><DirectionBadge direction={r.direction}/> {r.date} · {r.account} · {r.direction==='DEBIT'?'−':'+'}₹{r.amount.toLocaleString('en-IN')}</b><p className="mt-1 break-words text-gray-600">{r.description}</p></div>)}</div>:<p role="status" className="text-sm text-gray-500">Preparing match preview…</p>}</div>}
   {row.automatic&&<p className="rounded bg-blue-50 p-3 text-xs text-blue-700">This is a protected own-account transfer. Tags can label it, but it remains excluded from spending. Undo its transfer match first if that match is wrong.</p>}
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   <div className="flex flex-wrap gap-2"><button disabled={busy||(!selected&&!isNew)||(scope==='NARRATION'&&(!preview||preview.key!==previewKey||Boolean(previewError)))} className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy?'Saving…':scope==='NARRATION'?'Save narration rule':'Tag this transaction'}</button><button type="button" disabled={busy} onClick={()=>save('clear')} className={button}>Leave this entry unmarked</button>{row.hasTagOverride&&<button type="button" disabled={busy} onClick={()=>save('inherit')} className={button}>Use narration rules instead</button>}</div>
   <p className="text-xs leading-relaxed text-gray-500">Cash spending includes unmarked debits. Savings, investments and matched own-account transfers are excluded; tagged refunds reduce spending. Salary tags apply to credits. <Link href="/?tab=tags" className="text-blue-700 underline">Manage tags and rules</Link></p>
  </form>
 </dialog>;
}
export default function TagPicker({row,onSaved}:{row:any;onSaved:()=>void|Promise<void>}){
 const [open,setOpen]=useState(false);const {loading}=useTags();
 const label=row.tagName||(row.automatic?'Own-account transfer':row.category==='INCOME'?'Income':row.direction==='DEBIT'?'Unmarked spending':'Unmarked incoming');
 const disabled=loading||(row.source&&row.source!=='BANK_STATEMENT')||(row.status&&row.status!=='POSTED');
 return <div className="min-w-[150px] space-y-1"><button type="button" disabled={Boolean(disabled)} onClick={()=>setOpen(true)} className="max-w-[220px] truncate rounded-full border px-3 py-1.5 text-left text-xs font-medium disabled:opacity-50" style={{color:row.tagColor||'#64748b',borderColor:(row.tagColor||'#94a3b8')+'80',backgroundColor:(row.tagColor||'#94a3b8')+'15'}} title={row.automaticReason||'Tag this transaction or matching narrations'}>{label} <span aria-hidden>＋</span></button><p className="text-[10px] text-gray-500">{row.automatic?'Protected transfer':sourceNames[row.tagSource]||'Choose a tag'}</p>{row.cardBreakdown&&<Link href={`/?tab=statements&cardStatementId=${encodeURIComponent(row.cardBreakdown.statementId)}`} className="block text-[10px] text-blue-700 underline">Card detail · ₹{Number(row.cardBreakdown.covered).toLocaleString('en-IN')} itemised{row.cardBreakdown.unitemised>0?` · ₹${Number(row.cardBreakdown.unitemised).toLocaleString('en-IN')} unitemised`:''}</Link>}{open&&<TagDialog row={row} onSaved={onSaved} onClose={()=>setOpen(false)}/>}</div>;
}
