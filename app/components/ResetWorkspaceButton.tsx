'use client';
import {useRef,useState} from 'react';
import {workspaceFetch} from '@/lib/workspaces/client';
import {clearWorkspaceInsightsCache} from '@/lib/cache/insights';
import {resetConfirmation} from '@/lib/workspaces/reset-confirmation';
import ClearImportsButton from './ClearImportsButton';

export default function ResetWorkspaceButton({id,name,onReset}:{id:number;name:string|null;onReset:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const expected=resetConfirmation(name,id),label=name||'Workspace '+id;
 async function reset(event:React.FormEvent){
  event.preventDefault();if(busy||confirmation!==expected)return;
  setBusy(true);setError('');
  try{
   const response=await workspaceFetch('/api/v1/workspaces/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({workspaceId:id,confirmation})});
   const result=await response.json();if(!response.ok)throw new Error(result.error||'Reset failed.');
   await clearWorkspaceInsightsCache(String(id));
   dialog.current?.close();onReset();
  }catch(e){setError(e instanceof Error?e.message:'Reset failed.');}finally{setBusy(false);}
 }
 return <>
  <ClearImportsButton id={id} name={name} onReset={onReset}/>
  <button type="button" onClick={()=>{setConfirmation('');setError('');dialog.current?.showModal();}} className="rounded-xl bg-red-600 px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-500">Reset workspace</button>
  <dialog ref={dialog} onCancel={event=>{if(busy)event.preventDefault();}} aria-labelledby="reset-workspace-title" className="m-auto w-[min(94vw,520px)] rounded-2xl border border-red-200 bg-white p-6 text-gray-900 shadow-2xl backdrop:bg-black/70">
   <form onSubmit={reset} className="space-y-5">
    <div><p className="text-xs font-bold uppercase tracking-widest text-red-600">Permanent deletion</p><h2 id="reset-workspace-title" className="mt-2 text-2xl font-bold">Reset {label}?</h2></div>
    <p className="text-sm leading-relaxed">Delete all accounts, cards, transactions, holdings, statements and original files, audit and tax documents, jobs, goals, EMI schedules, tags, rules and corrections in this workspace. This cannot be undone.</p>
    <p className="text-sm text-gray-600">The workspace name stays so you can start fresh. Other workspaces and shared bank references stay intact. Standard classification options will be recreated. Finish any imports and uploads first.</p>
    <label className="block text-sm">Type <strong className="select-all">{expected}</strong> to confirm<input autoComplete="off" spellCheck={false} disabled={busy} value={confirmation} onChange={event=>setConfirmation(event.target.value)} className="mt-2 block w-full rounded-lg border border-gray-300 bg-white p-3"/></label>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    {busy&&<p role="status" className="text-sm">Removing workspace data and files… Keep this page open.</p>}
    <div className="flex flex-wrap justify-end gap-3"><button type="button" autoFocus disabled={busy} onClick={()=>dialog.current?.close()} className="rounded-lg border border-gray-300 px-4 py-3 text-sm disabled:opacity-50">Cancel</button><button type="submit" disabled={busy||confirmation!==expected} className="rounded-lg bg-red-600 px-5 py-3 font-bold text-white hover:bg-red-700 disabled:opacity-40">{busy?'Resetting…':'Delete everything in this workspace'}</button></div>
   </form>
  </dialog>
 </>;
}
