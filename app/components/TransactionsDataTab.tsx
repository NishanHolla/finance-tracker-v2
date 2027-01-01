'use client';

import { workspaceFetch } from '@/lib/workspaces/client';
import { useEffect, useMemo, useState } from 'react';
import { GridColDef } from '@mui/x-data-grid';
import { Transaction } from '../types';
import SpendingChannelPicker from './SpendingChannelPicker';
import TagPicker from './TagPicker';
import StatementSourceLink from './StatementSourceLink';
import StatementImportModal from './StatementImportModal';
import SearchableDataGrid from './SearchableDataGrid';
import TransactionNoteEditor from './TransactionNoteEditor';
import { SPENDING_CHANNELS } from '@/lib/channels/resolve';

export default function TransactionsTab({ transactions, onRefresh }: { transactions: Transaction[]; onRefresh: () => void }) {
  const [showImport, setShowImport] = useState(false);
  const [view, setView] = useState('statement');
  const [legacy, setLegacy] = useState<Transaction[]>([]);
  const [filters, setFilters] = useState({ accountId: '', from: '', to: '', direction: '', channel: '', classification: '' });
  const [matches, setMatches] = useState<any>({ candidates: [], linked: [] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      const response = await workspaceFetch('/api/v1/bank-transfers');
      if (!response.ok) throw new Error('Could not load transfer matches.');
      setMatches(await response.json());
    } catch (e) { setError(String(e)); }
  }
  useEffect(() => { void load(); }, [transactions]);
  async function chooseView(value: string) {
    setView(value);
    if (value === 'legacy') {
      try { const res = await workspaceFetch('/api/v1/transactions?source=LEGACY&limit=100'); if (!res.ok) throw new Error('Could not load legacy entries.'); setLegacy((await res.json()).transactions); } catch(e) { setError(String(e)); }
    }
  }
  async function changeMatch(body: any) {
    setBusy(true); setError('');
    try {
      const res = await workspaceFetch('/api/v1/bank-transfers', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error);
      await load(); onRefresh();
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not update match.'); }
    finally { setBusy(false); }
  }
  const allRows = useMemo(() => (view === 'legacy' ? legacy : transactions).map((t: any) => ({ ...t, id:t.txn_id, date:t.txn_ts, description:t.notes||t.merchant, userNote:t.userNote, account:t.account ? `${t.account.bank} — ${t.account.product_name}` : `Account #${t.account_id}`, direction:t.direction, amount:Number(t.amount), tagName:t.tagName, classification:t.category==='UNCLASSIFIED'?'Unclassified':t.tagName||t.category||'Unclassified', source:t.source })), [view, legacy, transactions]);
  const rows = useMemo(() => allRows.filter((row:any) => {
    const date=String(row.date).slice(0,10);
    return (!filters.accountId||String(row.account_id)===filters.accountId)
      &&(!filters.from||date>=filters.from)
      &&(!filters.to||date<=filters.to)
      &&(!filters.direction||row.direction===filters.direction)
      &&(!filters.channel||row.channel===filters.channel)
      &&(!filters.classification||row.classification===filters.classification);
  }),[allRows,filters]);
  const accountOptions = useMemo(()=>[...new Map(allRows.map((row:any)=>[String(row.account_id),{id:String(row.account_id),name:row.account}])).values()], [allRows]);
  const classificationOptions = useMemo(()=>[...new Set(allRows.map((row:any)=>row.classification))].sort(),[allRows]);
  const columns: GridColDef[] = [
    {field:'date', headerName:'Date', width:120, valueFormatter:(v:string)=>new Date(v).toLocaleDateString()},
    {field:'description',headerName:'Bank narration',flex:2,minWidth:200,renderCell:params=><div className="min-w-0"><span className="block truncate">{params.row.description}</span><StatementSourceLink id={params.row.source_statement_id}/><TransactionNoteEditor id={params.row.txn_id} source="BANK" note={params.row.userNote} onSaved={onRefresh}/></div>},
    {field:'account',headerName:'Account',flex:1,minWidth:180},
    {field:'direction',headerName:'Direction',width:110},
    {field:'amount',headerName:'Amount (INR)',type:'number',width:140,valueFormatter:(v:number)=>Number(v).toLocaleString()},
    {field:'channel',headerName:'Payment channel',width:195,renderCell:params=><SpendingChannelPicker row={params.row} onSaved={onRefresh}/>},
    {field:'tagName',headerName:'Tag / narration rule',width:230,renderCell:(params)=><TagPicker row={params.row} onSaved={onRefresh}/>},
  ];
  const leg = (row: any) => <div className="rounded border p-3"><strong>{row.account}</strong><p>{row.date} · {row.currency} {Number(row.amount).toLocaleString()}</p><p className="mt-1 break-words text-sm text-gray-600">{row.description}</p></div>;
  return <div className="p-6 text-gray-900">
    <div className="mb-4 flex flex-wrap justify-between gap-3"><div><h2 className="text-xl font-semibold">Bank transactions</h2><p className="text-sm text-gray-600">Bank statements are the source of truth. Tag individual entries or save narration rules here. Latest 100 entries are shown.</p></div><div className="flex flex-wrap gap-2"><a href="/?tab=tags#reconciliation" className="rounded border px-4 py-2">Review reconciliation</a><a href="/?tab=tags#narration-review" className="rounded border px-4 py-2">Resume narration review</a><a href="/statement-parser" className="rounded border px-4 py-2">Upload bank statement</a><button onClick={()=>setShowImport(true)} className="rounded bg-emerald-700 px-4 py-2 text-white">Import reviewed rows</button></div></div>
    <details className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs"><summary className="cursor-pointer font-medium">About these bank entries</summary><p className="mt-2 leading-relaxed">Card bill payments are bank outflows, shown separately in Audit. Individual card purchases and current card dues cannot be inferred from bank statements. Legacy entries are retained and excluded from bank-statement balances.</p></details>
    <div className="mb-4 flex gap-2">{[['statement','Bank statement entries'],['transfers','Own-account transfers'],['legacy','Legacy entries']].map(([value,label])=><button key={value} onClick={()=>chooseView(value)} className={`rounded border px-3 py-2 ${view===value?'bg-blue-100':''}`}>{label}</button>)}</div>
    {error&&<p role="alert" className="my-3 text-red-700">{error}</p>}
    {view==='transfers' ? <div className="space-y-5"><p>Equal opposite entries from your accounts within three days are candidates. A unique shared payment reference is matched automatically during import. Confirm other pairs after reviewing both narrations. Matching never adds ledger entries.</p><h3 className="font-semibold">Needs review ({matches.candidates.length})</h3>{matches.candidates.map((p:any)=><div key={`${p.debitId}-${p.creditId}`} className="space-y-2 rounded border p-4"><div className="grid gap-3 md:grid-cols-2">{leg(p.debit)}{leg(p.credit)}</div><p className="text-sm">{p.reason}</p><button disabled={busy} onClick={()=>changeMatch({debitId:p.debitId,creditId:p.creditId})} className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50">Confirm own-account transfer</button></div>)}{!matches.candidates.length&&<p className="text-gray-600">No unmatched pairs found. Import statements for both accounts to compare them. One-sided transfers remain unclassified for review.</p>}<h3 className="font-semibold">Matched transfers ({matches.linked.length})</h3>{matches.linked.map((p:any)=><div key={p.group} className="rounded border p-4"><div className="grid gap-3 md:grid-cols-2">{leg(p.debit)}{leg(p.credit)}</div><button disabled={busy} onClick={()=>changeMatch({action:'unlink',group:p.group})} className="mt-2 rounded border px-3 py-2">Undo match</button></div>)}</div> : <><div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <label className="text-xs text-gray-600">Account<select aria-label="Filter transactions by account" value={filters.accountId} onChange={e=>setFilters({...filters,accountId:e.target.value})} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"><option value="">All accounts</option>{accountOptions.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}</select></label>
      <label className="text-xs text-gray-600">From<input aria-label="Filter transactions from date" type="date" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"/></label>
      <label className="text-xs text-gray-600">To<input aria-label="Filter transactions to date" type="date" value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"/></label>
      <label className="text-xs text-gray-600">Direction<select aria-label="Filter transactions by direction" value={filters.direction} onChange={e=>setFilters({...filters,direction:e.target.value})} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"><option value="">Debits and credits</option><option value="DEBIT">Debits</option><option value="CREDIT">Credits</option></select></label>
      <label className="text-xs text-gray-600">Payment channel<select aria-label="Filter transactions by payment channel" value={filters.channel} onChange={e=>setFilters({...filters,channel:e.target.value})} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"><option value="">All channels</option>{Object.entries(SPENDING_CHANNELS).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label className="text-xs text-gray-600">Classification<select aria-label="Filter transactions by classification" value={filters.classification} onChange={e=>setFilters({...filters,classification:e.target.value})} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"><option value="">All classifications</option>{classificationOptions.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    </div><div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500"><span>{rows.length} matching of {allRows.length} loaded entries · filters apply to the latest 100 shown here</span><button type="button" onClick={()=>setFilters({accountId:'',from:'',to:'',direction:'',channel:'',classification:''})} disabled={!Object.values(filters).some(Boolean)} className="rounded border px-3 py-1.5 disabled:opacity-50">Clear filters</button></div><SearchableDataGrid rows={rows} columns={columns} emptyMessage={view==='legacy'?'No legacy entries.':'Upload and import a bank statement to see transactions.'} height={560}/></>}
    {showImport&&<StatementImportModal onClose={()=>setShowImport(false)} onSuccess={()=>{setShowImport(false);onRefresh();}}/>}
  </div>;
}
