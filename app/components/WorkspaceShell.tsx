'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppIcon,{BrandMark} from './AppIcon';

import { ThemeProvider, createTheme } from '@mui/material/styles';
import PrivacyShield from './PrivacyShield';
import ResetWorkspaceButton from './ResetWorkspaceButton';
import { TagsProvider } from './TagsProvider';
import {ACTIVE_REGION,UPCOMING_REGIONS} from '@/lib/regions/india';
import { WORKSPACE_STORAGE } from '@/lib/workspaces/client';
type Workspace = { id:number; name:string|null; kind:string; isDemo?:boolean };
const kinds: Record<string,string> = {PERSONAL:'Personal',BUSINESS:'Business',FAMILY:'Family',OTHER:'Other'};
export default function WorkspaceShell({children}:{children:React.ReactNode}) {
  const [workspaces,setWorkspaces]=useState<Workspace[]>([]);
  const [resetVersion,setResetVersion]=useState(0);
  const [selected,setSelected]=useState<number|null>(null);
  const [loading,setLoading]=useState(true), [error,setError]=useState('');
  const [dark,setDark]=useState(false),[menuOpen,setMenuOpen]=useState(false);
  const [editor,setEditor]=useState<'create'|'rename'|null>(null);
  const [name,setName]=useState(''),[kind,setKind]=useState('PERSONAL'),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
  useEffect(()=>{const saved=localStorage.getItem('finance-theme');setDark(saved ? saved==='dark' : matchMedia('(prefers-color-scheme: dark)').matches);},[]);
  useEffect(()=>{document.documentElement.classList.toggle('dark',dark);document.documentElement.style.colorScheme=dark?'dark':'light';},[dark]);
  const theme=useMemo(()=>createTheme({palette:{mode:dark?'dark':'light',primary:{main:dark?'#93b4ff':'#2563eb'},background:{default:dark?'#0b1220':'#f9fafb',paper:dark?'#152033':'#ffffff'}},typography:{fontFamily:'inherit'}}),[dark]);
  function activate(id:number) {sessionStorage.setItem(WORKSPACE_STORAGE,String(id));setSelected(id);setEditor(null);setMenuOpen(false);}
  async function load() {
    setLoading(true);setError('');
    try {const r=await fetch('/api/v1/workspaces',{cache:'no-store'});const data=await r.json();if(!r.ok)throw new Error(data.error||'Could not load workspaces.');setWorkspaces(data.workspaces);const remembered=Number(sessionStorage.getItem(WORKSPACE_STORAGE));const active=data.workspaces.find((w:Workspace)=>w.id===remembered)||data.workspaces.find((w:Workspace)=>w.isDemo)||data.workspaces[0];if(active)activate(active.id);}
    catch(e){setError(e instanceof Error?e.message:'Could not load workspaces.');}finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{if(!menuOpen)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenuOpen(false);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[menuOpen]);
  const current=workspaces.find(w=>w.id===selected);
  function openEditor(mode:'create'|'rename') {setMenuOpen(false);setEditor(mode);setName(mode==='rename'?current?.name||'':'');setKind(mode==='rename'?current?.kind||'PERSONAL':'PERSONAL');setFormError('');}
  async function save(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setFormError('');
    try {const r=await fetch('/api/v1/workspaces',{method:editor==='rename'?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,kind,...(editor==='rename'?{id:selected}:{})})});const data=await r.json();if(!r.ok)throw new Error(data.error||'Could not save workspace.');setWorkspaces(prev=>editor==='rename'?prev.map(w=>w.id===data.workspace.id?{...w,...data.workspace}:w):[...prev,data.workspace]);activate(data.workspace.id);}
    catch(e){setFormError(e instanceof Error?e.message:'Could not save workspace.');}finally{setBusy(false);}
  }
  return <ThemeProvider theme={theme}>
    <PrivacyShield />
    <div className="app-frame">
    <a href="#app-content" className="skip-link">Skip to content</a>
    <header className="app-topbar"><div className="topbar-inner">
     <Link href="/?tab=insights" className="app-brand" aria-label="Finance Tracker home"><BrandMark/><span>Finance Tracker<span className="brand-caption">Your money. A clearer picture.</span></span></Link>
     <div className="topbar-controls"><div className="workspace-control"><label htmlFor="finance-workspace">Workspace</label><div className="workspace-select-row"><select id="finance-workspace" value={selected??''} disabled={loading||busy} onChange={e=>activate(Number(e.target.value))}><option value="" disabled>{loading?'Loading…':'Choose workspace'}</option>{workspaces.map(w=><option key={w.id} value={w.id}>{w.name||'Workspace '+w.id}</option>)}</select><div className="workspace-menu-wrap"><button aria-label="Manage workspaces" title="Manage workspaces" aria-expanded={menuOpen} onClick={()=>setMenuOpen(!menuOpen)} className="icon-button"><AppIcon name="more"/></button>{menuOpen&&<><button className="menu-dismiss" aria-label="Close workspace menu" onClick={()=>setMenuOpen(false)}/><div className="workspace-menu"><button disabled={loading||busy} onClick={()=>openEditor('create')}><AppIcon name="add"/>New workspace</button>{current&&<button disabled={busy} onClick={()=>openEditor('rename')}><AppIcon name="instruments"/>Edit workspace</button>}</div></>}</div></div></div>
     <div className="region-control"><AppIcon name="region"/><label className="sr-only" htmlFor="finance-region">Region</label><select id="finance-region" value={ACTIVE_REGION.code} onChange={()=>{}}><option value="IN">India · INR</option>{UPCOMING_REGIONS.map(region=><option key={region.code} value={region.code} disabled>{region.name} · Coming soon</option>)}</select></div>
     <button type="button" title={dark?'Light mode':'Dark mode'} aria-label={dark?'Switch to light mode':'Switch to dark mode'} aria-pressed={dark} onClick={()=>{const next=!dark;setDark(next);localStorage.setItem('finance-theme',next?'dark':'light');}} className="icon-button theme-control"><AppIcon name={dark?'light':'dark'}/></button>
     <Link href="/statement-parser" className="topbar-upload"><AppIcon name="upload"/><span>Upload statement</span></Link>
     </div>
    </div></header>
    {current?.isDemo&&<div className="demo-ribbon"><span className="demo-badge">DEMO</span><span>You’re exploring fictional finances. Your other workspaces stay separate.</span></div>}
    {editor&&<div className="border-b border-gray-200 bg-white p-4 text-gray-900"><form onSubmit={save} className="mx-auto max-w-7xl"><h2 className="mb-3 font-semibold">{editor==='rename'?'Edit workspace':'Create a workspace'}</h2><div className="flex flex-wrap items-end gap-3"><label className="text-sm">Workspace name<input aria-label="Workspace name" autoFocus required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Personal, Business, Family…" className="mt-1 block rounded-md border border-gray-300 bg-white px-3 py-2"/></label><label className="text-sm">Type<select aria-label="Workspace type" value={kind} onChange={e=>setKind(e.target.value)} className="mt-1 block rounded-md border border-gray-300 bg-white px-3 py-2">{Object.entries(kinds).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><button disabled={busy} className="rounded-md bg-blue-700 px-4 py-2 text-sm text-white disabled:opacity-50">{busy?'Saving…':editor==='rename'?'Save workspace':'Create & switch'}</button><button type="button" disabled={busy} onClick={()=>setEditor(null)} className="rounded-md border border-gray-300 px-3 py-2 text-sm">Cancel</button></div>{formError&&<p role="alert" className="mt-2 text-red-700">{formError}</p>}<p className="mt-3 text-sm text-gray-600">Each workspace keeps its own accounts, statements, holdings and audit records. No login is required.</p></form></div>}
    <div id="app-content" className="app-body" tabIndex={-1}>
    {loading?<p className="p-8 text-gray-600" role="status">Loading workspaces…</p>:error?<div className="p-8 text-gray-900"><p role="alert">{error}</p><p className="mt-2 text-sm text-gray-600">Check the database connection and run the workspace migration.</p><button onClick={load} className="mt-3 rounded border px-3 py-2">Retry</button></div>:current?<div key={`${current.id}:${resetVersion}`} data-workspace-id={current.id}><TagsProvider>{children}</TagsProvider></div>:<p className="p-8 text-gray-600">Create a workspace to get started.</p>}
    </div>
    {current&&!loading&&<div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-6"><p className="text-sm text-gray-500">Start fresh in <strong>{current.name||'Workspace '+current.id}</strong></p><ResetWorkspaceButton key={current.id} id={current.id} name={current.name} onReset={()=>setResetVersion(value=>value+1)}/></div>}
    <footer className="app-footer"><div><span className="footer-brand">Finance Tracker</span><span className="footer-region">India · INR</span></div><p>Made with <AppIcon name="heart" className="footer-heart"/> love by <strong>Nishan Holla</strong> in <abbr title="Bengaluru">BLR</abbr></p></footer>
    </div>
  </ThemeProvider>;
}
