'use client';
import { useEffect, useMemo, useState } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import PrivacyShield from './PrivacyShield';
import { TagsProvider } from './TagsProvider';
import {ACTIVE_REGION,UPCOMING_REGIONS} from '@/lib/regions/india';
import { WORKSPACE_STORAGE } from '@/lib/workspaces/client';
type Workspace = { id:number; name:string|null; kind:string; isDemo?:boolean };
const kinds: Record<string,string> = {PERSONAL:'Personal',BUSINESS:'Business',FAMILY:'Family',OTHER:'Other'};
export default function WorkspaceShell({children}:{children:React.ReactNode}) {
  const [workspaces,setWorkspaces]=useState<Workspace[]>([]);
  const [selected,setSelected]=useState<number|null>(null);
  const [loading,setLoading]=useState(true), [error,setError]=useState('');
  const [dark,setDark]=useState(false);
  const [editor,setEditor]=useState<'create'|'rename'|null>(null);
  const [name,setName]=useState(''),[kind,setKind]=useState('PERSONAL'),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
  useEffect(()=>{const saved=localStorage.getItem('finance-theme');setDark(saved ? saved==='dark' : matchMedia('(prefers-color-scheme: dark)').matches);},[]);
  useEffect(()=>{document.documentElement.classList.toggle('dark',dark);document.documentElement.style.colorScheme=dark?'dark':'light';},[dark]);
  const theme=useMemo(()=>createTheme({palette:{mode:dark?'dark':'light',primary:{main:dark?'#93b4ff':'#2563eb'},background:{default:dark?'#0b1220':'#f9fafb',paper:dark?'#152033':'#ffffff'}},typography:{fontFamily:'inherit'}}),[dark]);
  function activate(id:number) {sessionStorage.setItem(WORKSPACE_STORAGE,String(id));setSelected(id);setEditor(null);}
  async function load() {
    setLoading(true);setError('');
    try {const r=await fetch('/api/v1/workspaces',{cache:'no-store'});const data=await r.json();if(!r.ok)throw new Error(data.error||'Could not load workspaces.');setWorkspaces(data.workspaces);const remembered=Number(sessionStorage.getItem(WORKSPACE_STORAGE));const active=data.workspaces.find((w:Workspace)=>w.id===remembered)||data.workspaces.find((w:Workspace)=>w.isDemo)||data.workspaces[0];if(active)activate(active.id);}
    catch(e){setError(e instanceof Error?e.message:'Could not load workspaces.');}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  const current=workspaces.find(w=>w.id===selected);
  function openEditor(mode:'create'|'rename') {setEditor(mode);setName(mode==='rename'?current?.name||'':'');setKind(mode==='rename'?current?.kind||'PERSONAL':'PERSONAL');setFormError('');}
  async function save(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setFormError('');
    try {const r=await fetch('/api/v1/workspaces',{method:editor==='rename'?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,kind,...(editor==='rename'?{id:selected}:{})})});const data=await r.json();if(!r.ok)throw new Error(data.error||'Could not save workspace.');setWorkspaces(prev=>editor==='rename'?prev.map(w=>w.id===data.workspace.id?{...w,...data.workspace}:w):[...prev,data.workspace]);activate(data.workspace.id);}
    catch(e){setFormError(e instanceof Error?e.message:'Could not save workspace.');}finally{setBusy(false);}
  }
  return <ThemeProvider theme={theme}>
    <PrivacyShield />
    <div className="border-b border-gray-200 bg-white px-4 py-3 text-gray-900"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2"><label htmlFor="finance-workspace" className="text-sm font-semibold">Workspace</label><select id="finance-workspace" value={selected??''} disabled={loading||busy} onChange={e=>activate(Number(e.target.value))} className="max-w-[240px] rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"><option value="" disabled>{loading?'Loading…':'Choose workspace'}</option>{workspaces.map(w=><option key={w.id} value={w.id}>{w.name||'Workspace '+w.id} · {kinds[w.kind]||w.kind}</option>)}</select><button onClick={()=>openEditor('create')} disabled={loading||busy} className="rounded-md border border-gray-300 px-3 py-2 text-sm">New workspace</button>{current&&<button onClick={()=>openEditor('rename')} disabled={busy} className="rounded-md border border-gray-300 px-3 py-2 text-sm">Edit workspace</button>}</div>
      <div className="flex flex-wrap items-center gap-3"><div className="flex flex-col gap-1"><label htmlFor="finance-region" className="text-xs font-semibold text-gray-500">Region</label><select id="finance-region" aria-label="Region" value={ACTIVE_REGION.code} onChange={()=>{}} className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"><option value="IN">India · INR ₹</option>{UPCOMING_REGIONS.map(region=><option key={region.code} value={region.code} disabled>{region.name} · Coming soon</option>)}</select></div>
      <button type="button" aria-label={dark?'Switch to light mode':'Switch to dark mode'} aria-pressed={dark} onClick={()=>{const next=!dark;setDark(next);localStorage.setItem('finance-theme',next?'dark':'light');}} className="rounded-md border border-gray-300 bg-gray-50 px-3 py-2 text-sm font-medium">{dark?'☀ Light mode':'☾ Dark mode'}</button></div>
    </div></div>
    {current?.isDemo&&<div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">Demo workspace · All accounts, transactions and documents are fictional. Your other workspaces stay separate.</div>}
    {editor&&<div className="border-b border-gray-200 bg-white p-4 text-gray-900"><form onSubmit={save} className="mx-auto max-w-7xl"><h2 className="mb-3 font-semibold">{editor==='rename'?'Edit workspace':'Create a workspace'}</h2><div className="flex flex-wrap items-end gap-3"><label className="text-sm">Workspace name<input aria-label="Workspace name" autoFocus required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Personal, Business, Family…" className="mt-1 block rounded-md border border-gray-300 bg-white px-3 py-2"/></label><label className="text-sm">Type<select aria-label="Workspace type" value={kind} onChange={e=>setKind(e.target.value)} className="mt-1 block rounded-md border border-gray-300 bg-white px-3 py-2">{Object.entries(kinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><button disabled={busy} className="rounded-md bg-blue-700 px-4 py-2 text-sm text-white disabled:opacity-50">{busy?'Saving…':editor==='rename'?'Save workspace':'Create & switch'}</button><button type="button" disabled={busy} onClick={()=>setEditor(null)} className="rounded-md border border-gray-300 px-3 py-2 text-sm">Cancel</button></div>{formError&&<p role="alert" className="mt-2 text-red-700">{formError}</p>}<p className="mt-3 text-sm text-gray-600">Each workspace keeps its own accounts, statements, holdings and audit records. No login is required.</p></form></div>}
    {loading?<p className="p-8 text-gray-600" role="status">Loading workspaces…</p>:error?<div className="p-8 text-gray-900"><p role="alert">{error}</p><p className="mt-2 text-sm text-gray-600">Check the database connection and run the workspace migration.</p><button onClick={load} className="mt-3 rounded border px-3 py-2">Retry</button></div>:current?<div key={current.id} data-workspace-id={current.id}><TagsProvider>{children}</TagsProvider></div>:<p className="p-8 text-gray-600">Create a workspace to get started.</p>}
  </ThemeProvider>;
}
