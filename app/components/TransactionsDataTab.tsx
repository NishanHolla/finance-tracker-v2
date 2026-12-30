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

export default function TransactionsTab({ transactions, onRefresh }: { transactions: Transaction[]; onRefresh: () => void }) {
  const [showImport, setShowImport] = useState(false);
  const [view, setView] = useState('statement');
  const [legacy, setLegacy] = useState<Transaction[]>([]);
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
  const rows = useMemo(() => (view === 'legacy' ? legacy : transactions).map((t: any) => ({ ...t, id:t.txn_id, date:t.txn_ts, description:t.notes||t.merchant, account:t.account ? `${t.account.bank} — ${t.account.product_name}` : `Account #${t.account_id}`, direction:t.direction, amount:Number(t.amount), tagName:t.tagName, source:t.source })), [view, legacy, transactions]);
  const columns: GridColDef[] = [
    {field:'date', headerName:'Date', width:120, valueFormatter:(v:string)=>new Date(v).toLocaleDateString()},
    {field:'description',headerName:'Bank narration',flex:2,minWidth:200,renderCell:params=><div className="truncate"><span>{params.row.description}</span><StatementSourceLink id={params.row.source_statement_id}/></div>},
    {field:'account',headerName:'Account',flex:1,minWidth:180},
    {field:'direction',headerName:'Direction',width:110},
    {field:'amount',headerName:'Amount (INR)',type:'number',width:140,valueFormatter:(v:number)=>Number(v).toLocaleString()},
    {field:'channel',headerName:'Payment channel',width:195,renderCell:params=><SpendingChannelPicker row={params.row} onSaved={onRefresh}/>},
    {field:'tagName',headerName:'Tag / narration rule',width:230,renderCell:(params)=><TagPicker row={params.row} onSaved={onRefresh}/>},
  ];
  const leg = (row: any) => <div className="rounded border p-3"><strong>{row.account}</strong><p>{row.date} · {row.currency} {Number(row.amount).toLocaleString()}</p><p className="mt-1 break-words text-sm text-gray-600">{row.description}</p></div>;
  return <div className="p-6 text-gray-900">
    <div className="mb-4 flex flex-wrap justify-between gap-3"><div><h2 className="text-xl font-semibold">Bank transactions</h2><p className="text-sm text-gray-600">Bank statements are the source of truth. Tag individual entries or save narration rules here. Latest 100 entries are shown.</p></div><div className="flex flex-wrap gap-2"><a href="/?tab=tags#narration-review" className="rounded border px-4 py-2">Resume narration review</a><a href="/statement-parser" className="rounded border px-4 py-2">Upload bank statement</a><button onClick={()=>setShowImport(true)} className="rounded bg-emerald-700 px-4 py-2 text-white">Import reviewed rows</button></div></div>
    <details className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs"><summary className="cursor-pointer font-medium">About these bank entries</summary><p className="mt-2 leading-relaxed">Card bill payments are bank outflows, shown separately in Audit. Individual card purchases and current card dues cannot be inferred from bank statements. Legacy entries are retained and excluded from bank-statement balances.</p></details>
    <div className="mb-4 flex gap-2">{[['statement','Bank statement entries'],['transfers','Own-account transfers'],['legacy','Legacy entries']].map(([value,label])=><button key={value} onClick={()=>chooseView(value)} className={`rounded border px-3 py-2 ${view===value?'bg-blue-100':''}`}>{label}</button>)}</div>
    {error&&<p role="alert" className="my-3 text-red-700">{error}</p>}
    {view==='transfers' ? <div className="space-y-5"><p>Equal opposite entries from your accounts within three days are candidates. A unique shared payment reference is matched automatically during import. Confirm other pairs after reviewing both narrations. Matching never adds ledger entries.</p><h3 className="font-semibold">Needs review ({matches.candidates.length})</h3>{matches.candidates.map((p:any)=><div key={`${p.debitId}-${p.creditId}`} className="space-y-2 rounded border p-4"><div className="grid gap-3 md:grid-cols-2">{leg(p.debit)}{leg(p.credit)}</div><p className="text-sm">{p.reason}</p><button disabled={busy} onClick={()=>changeMatch({debitId:p.debitId,creditId:p.creditId})} className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-50">Confirm own-account transfer</button></div>)}{!matches.candidates.length&&<p className="text-gray-600">No unmatched pairs found. Import statements for both accounts to compare them. One-sided transfers remain unclassified for review.</p>}<h3 className="font-semibold">Matched transfers ({matches.linked.length})</h3>{matches.linked.map((p:any)=><div key={p.group} className="rounded border p-4"><div className="grid gap-3 md:grid-cols-2">{leg(p.debit)}{leg(p.credit)}</div><button disabled={busy} onClick={()=>changeMatch({action:'unlink',group:p.group})} className="mt-2 rounded border px-3 py-2">Undo match</button></div>)}</div> : <SearchableDataGrid rows={rows} columns={columns} emptyMessage={view==='legacy'?'No legacy entries.':'Upload and import a bank statement to see transactions.'} height={560}/>}
    {showImport&&<StatementImportModal onClose={()=>setShowImport(false)} onSuccess={()=>{setShowImport(false);onRefresh();}}/>}
  </div>;
}
