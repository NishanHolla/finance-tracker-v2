'use client';
import {useEffect,useRef,useState} from 'react';
import {workspaceFetch} from '@/lib/workspaces/client';
const field='w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';
const button='rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 disabled:opacity-50';
type Props={id:number;source:'BANK'|'CARD';note?:string|null;onSaved:()=>void|Promise<void>};

export default function TransactionNoteEditor({id,source,note,onSaved}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const [editing,setEditing]=useState(false),[value,setValue]=useState(note||''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(editing&&!dialog.current?.open)dialog.current?.showModal();
  else if(!editing&&dialog.current?.open)dialog.current.close();
 },[editing]);
 useEffect(()=>{if(!editing)setValue(note||'');},[note,editing]);
 async function save(next=value){
  setBusy(true);setError('');
  try{
   const path=source==='BANK'?`/api/v1/transactions/${id}/note`:`/api/v1/card-statements/lines/${id}/note`;
   const response=await workspaceFetch(path,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({note:next})});
   const result=await response.json();
   if(!response.ok)throw new Error(result.error||'Could not save your note.');
   await onSaved();setEditing(false);
  }catch(e){setError(e instanceof Error?e.message:'Could not save your note.');}
  finally{setBusy(false);}
 }
 return <div className="min-w-0">
  {note&&<p title={note} className="max-w-[260px] truncate text-xs text-gray-600">Your description: {note}</p>}
  <button type="button" onClick={()=>{setError('');setEditing(true);}} className="text-xs text-blue-700 underline">{note?'Edit description / note':'Add description / note'}</button>
  {editing&&<dialog ref={dialog} onCancel={event=>{event.preventDefault();if(!busy)setEditing(false);}} className="m-auto w-[min(94vw,520px)] rounded-xl border border-gray-200 bg-white p-5 text-gray-900 shadow-xl backdrop:bg-black/50">
   <form onSubmit={event=>{event.preventDefault();void save();}} className="space-y-3">
    <h2 className="text-lg font-semibold">Your description or note</h2>
    <p className="text-xs text-gray-500">This note is private to your workspace and does not change the imported narration.</p>
    <textarea aria-label="Your transaction note" autoFocus maxLength={2000} rows={5} value={value} onChange={event=>setValue(event.target.value)} className={field}/>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
     {note&&<button type="button" disabled={busy} onClick={()=>void save('')} className={button}>Clear note</button>}
     <button type="button" disabled={busy} onClick={()=>setEditing(false)} className={button}>Cancel</button>
     <button type="submit" disabled={busy} className="rounded-lg bg-blue-700 px-3 py-2 text-sm text-white disabled:opacity-50">{busy?'Saving…':'Save note'}</button>
    </div>
   </form>
  </dialog>}
 </div>;
}
