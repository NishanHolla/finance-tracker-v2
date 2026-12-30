'use client';

import { workspaceFetch } from '@/lib/workspaces/client';

import Link from 'next/link';
import StatementArchiveOptions,{emptyArchiveChoice} from '../components/StatementArchiveOptions';
import ImportTagSuggestions from '../components/ImportTagSuggestions';
import StatementViewer from '../components/StatementViewer';
import { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../lib/api';
import { FinancialAccount } from '../types';

type StatementRow = {
  date: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
  reviewNote?: string;
  reviewAmount?: string;
};

const API_BASE = '/api/statement-parser';

function isImportableAccount(account: FinancialAccount) {
  return account.account_type === 'BANK' || account.account_type === 'CREDIT';
}

function accountLabel(account: FinancialAccount) {
  const name = account.instrument?.instrumentDisplayName || account.product_name;
  return `${name} — ${account.bank} (${account.account_type === 'CREDIT' ? 'Credit Card' : 'Bank'})`;
}

export default function StatementParserPage() {
  const [mode,setMode]=useState('BANK');
  const [suggestionIds,setSuggestionIds]=useState<number[]>([]),[showSuggestions,setShowSuggestions]=useState(false);
  const [archive,setArchive]=useState(emptyArchiveChoice);
  const [savedStatement,setSavedStatement]=useState<any>(null);
  const [viewOriginal,setViewOriginal]=useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<StatementRow[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<number | ''>('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const importableAccounts = useMemo(
    () => accounts.filter((a) => mode==='CREDIT_CARD'?a.account_type==='CREDIT':a.is_active&&a.account_type==='BANK'),
    [accounts,mode]
  );

  const selectedAccount = useMemo(
    () => importableAccounts.find((a) => a.account_id === selectedAccountId),
    [importableAccounts, selectedAccountId]
  );

  useEffect(() => {
    if(new URLSearchParams(window.location.search).get('type')==='credit-card')setMode('CREDIT_CARD');
    loadAccounts();
  }, []);

  const loadAccounts = async () => {
    try {
      const data = await apiClient.getAccounts();
      const list = data.accounts.filter(isImportableAccount);
      setAccounts(list);
      if (selectedAccountId && !list.some((a) => a.account_id === selectedAccountId)) {
        setSelectedAccountId('');
      }
    } catch (err) {
      console.error(err);
      setAccounts([]);
    }
  };

  const parseStatement = async () => {
    if (!file || !selectedAccount) {
      setError('Choose an account and PDF statement first.');
      return;
    }

    setLoading(true);
    setRows([]);
    setSavedStatement(null);
    setError(null);
    setMessage(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('accountId', String(selectedAccountId));
      formData.append('saveOriginal',String(archive.saveOriginal));
      formData.append('name',archive.name);formData.append('periodStart',archive.periodStart);formData.append('periodEnd',archive.periodEnd);

      const response = await workspaceFetch(mode==='CREDIT_CARD'?'/api/credit-card-parser/upload':`${API_BASE}/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      if(data.statement)setSavedStatement(data.statement);

      if (!response.ok) {
        throw new Error(data.error || 'Failed to parse PDF');
      }

      setRows(Array.isArray(data)?data:data.rows);
      await loadAccounts();
      setMessage(`Parsed ${(Array.isArray(data)?data:data.rows).length} transaction(s). Review the amounts and debit/credit direction, then import.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse PDF');
    } finally {
      setLoading(false);
    }
  };

  const updateRow = (index: number, field: keyof StatementRow, value: string) => {
    setRows((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: value } : row,
      ),
    );
  };

  const downloadCsv = async () => {
    setError(null);
    setMessage(null);

    try {
      const response = await workspaceFetch(`${API_BASE}/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rows),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to download CSV');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'transactions.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download CSV');
    }
  };

  const ingestRows = async () => {
    if (!selectedAccount) {
      setError('Select an existing account before importing.');
      return;
    }

    if (rows.length === 0) {
      setError('Parse a statement first.');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    const accountName =
      selectedAccount.instrument?.instrumentDisplayName ||
      `${selectedAccount.bank} - ${selectedAccount.product_name}`;

    try {
      const response = await workspaceFetch(mode==='CREDIT_CARD'?'/api/v1/card-statements':`${API_BASE}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows, accountName, accountId: selectedAccountId, sourceStatementId:savedStatement?.id||null, name:archive.name||file?.name?.replace(/\.pdf$/i,'')||'Credit-card statement',periodStart:archive.periodStart,periodEnd:archive.periodEnd, importNow: true }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to ingest transactions');
      }

      setMessage(data.message + (mode==='CREDIT_CARD'?' Open Documents & statements to classify card detail and link the bank bill.':' Review suggested categories, or open Insights to explore the imported transactions.'));
      setSuggestionIds(data.transactionIds||[]);setShowSuggestions(Boolean(data.transactionIds?.length));
      setRows([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ingest transactions');
    } finally {
      setLoading(false);
    }
  };

  const unclearRows = rows.filter(row => (Number(row.debit || 0) > 0) === (Number(row.credit || 0) > 0)).length;
  const canIngest = rows.length > 0 && !!selectedAccount && !loading && unclearRows === 0;

  return (
    <div className="min-h-screen bg-gray-50">
      {viewOriginal&&savedStatement&&<StatementViewer id={savedStatement.id} onClose={()=>setViewOriginal(false)}/>}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Statement Parser</h1>
            <p className="mt-2 text-gray-600">
              Upload a bank or credit-card PDF and review its rows. Card entries stay separate and enrich bank bill payments only after you link them.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Back to Finance Tracker
          </Link>
        </div>

        <div className="bg-white shadow rounded-lg p-6 space-y-6">
          <label className="block text-sm font-medium text-gray-700">Statement type<select aria-label="Statement type" disabled={loading} value={mode} onChange={event=>{setMode(event.target.value);setRows([]);setSavedStatement(null);setFile(null);setSelectedAccountId('');setMessage(null);setError(null);setSuggestionIds([]);setShowSuggestions(false);}} className="mt-2 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900"><option value="BANK">Bank statement → cash ledger</option><option value="CREDIT_CARD">Credit-card statement → bill detail only</option></select></label>
          {mode==='CREDIT_CARD'&&<p className="rounded-lg bg-blue-50 p-3 text-sm text-gray-700">Card purchases are kept separate from bank transactions. After import, link the statement to an existing Card bills debit under <Link href="/?tab=statements" className="text-blue-700 underline">Documents &amp; statements</Link>. Missing statement detail stays as card spending. Debit means purchases/fees; Credit means refunds, rewards or repayments.</p>}
          {mode==='CREDIT_CARD'&&rows.some(row=>row.reviewAmount)&&<button type="button" disabled={loading} onClick={()=>setRows(current=>current.map(row=>row.reviewAmount&&!row.debit&&!row.credit?{...row,debit:row.reviewAmount,reviewAmount:undefined,reviewNote:'Unsigned amount set as purchase by your review choice. Check for refunds and repayments.'}:row))} className="rounded border border-amber-300 px-3 py-2 text-sm text-amber-900">Treat unsigned card amounts as purchases (review first)</button>}
          {unclearRows > 0 && <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{unclearRows} row(s) need a debit or credit amount before ingesting. Correct or discard uncertain rows; the parser does not guess unclear directions.</p>}
          {rows.some(row => row.reviewNote) && <details className="text-sm text-amber-900"><summary className="cursor-pointer">Parser review notes</summary><ul className="mt-2 list-disc pl-5">{rows.map((row,index)=>row.reviewNote&&<li key={index}>Row {index+1}: {row.reviewNote}</li>)}</ul></details>}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="statement-file" className="block text-sm font-medium text-gray-700 mb-2">
                {mode==='CREDIT_CARD'?'Credit-card statement PDF':'Bank statement PDF'}
              </label>
              <input
                id="statement-file"
                key={mode}
                disabled={loading}
                type="file"
                accept="application/pdf,.pdf"
                onChange={(event) => { setRows([]); setSavedStatement(null); setFile(event.target.files?.[0] ?? null); }}
                className="block w-full text-sm text-gray-700"
              />
            </div>
            <button
              type="button"
              onClick={parseStatement}
              disabled={loading || !file || !selectedAccount}
              className="rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Working...' : 'Parse'}
            </button>
          </div>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
            <div className="flex-1">
              <label htmlFor="account-select" className="block text-sm font-medium text-gray-700 mb-2">
                {mode==='CREDIT_CARD'?'Credit-card account':'Bank account'} (select before parsing) <span className="text-red-500">*</span>
              </label>
              <select
                id="account-select"
                disabled={loading}
                value={selectedAccountId}
                onChange={(event) => { setRows([]); setSavedStatement(null); setSelectedAccountId(event.target.value ? Number(event.target.value) : ''); }}
                className="w-full min-w-[280px] rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 bg-white"
                required
              >
                <option value="">-- Select existing account --</option>
                {importableAccounts.map((account) => (
                  <option key={account.account_id} value={account.account_id}>
                    {accountLabel(account)}
                  </option>
                ))}
              </select>
              {importableAccounts.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  No matching accounts found. Create one on the dashboard first.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={loadAccounts}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-900 bg-white hover:bg-gray-50"
            >
              Refresh Accounts
            </button>
          </div>

          <StatementArchiveOptions value={archive} onChange={setArchive} filename={file?.name}/>
          {savedStatement&&<div className="flex flex-wrap items-center gap-3 rounded border border-green-200 bg-green-50 p-3 text-sm text-gray-900"><span>Original saved as <b>{savedStatement.name}</b>.</span><button onClick={()=>setViewOriginal(true)} className="text-blue-700 underline">View original</button><Link href="/?tab=statements" className="text-blue-700 underline">Statements library</Link></div>}
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {message && (
            <div className="rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
              {message}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse">
              <thead>
                <tr className="bg-gray-50">
                  {['Date', 'Description', 'Debit', 'Credit', 'Balance', 'Review'].map((heading) => (
                    <th
                      key={heading}
                      className="border border-gray-200 px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-gray-500"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="border border-gray-200 px-3 py-8 text-center text-sm text-gray-500">
                      Upload and parse a statement to preview transactions here.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => (
                    <tr key={`${row.date}-${index}`}>
                      {(['date', 'description', 'debit', 'credit', 'balance'] as const).map((field) => (
                        <td key={field} className="border border-gray-200 p-0">
                          <input
                            value={row[field]}
                            onChange={(event) => updateRow(index, field, event.target.value)}
                            className="w-full min-w-[120px] border-0 bg-yellow-50 px-3 py-2 text-sm text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </td>
                      ))}
                      <td className="border border-gray-200 px-3 py-2"><button type="button" disabled={loading} aria-label={`Discard parsed row ${index + 1}`} onClick={() => setRows(current => current.filter((_, rowIndex) => rowIndex !== index))} className="text-sm font-medium text-red-700 hover:underline">Discard row</button></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={downloadCsv}
              disabled={rows.length === 0}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm text-gray-900 bg-white hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Download CSV
            </button>
            <button
              type="button"
              onClick={ingestRows}
              disabled={!canIngest}
              className="rounded-md bg-green-600 px-4 py-2 text-sm text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
              title={!selectedAccount ? 'Select an account first' : undefined}
            >
              {mode==='CREDIT_CARD'?'Save separate card entries':'Import reviewed transactions'}
            </button>
          </div>
        </div>
      </div>
      {suggestionIds.length>0&&<button type="button" onClick={()=>setShowSuggestions(true)} className="m-4 rounded border border-blue-300 px-4 py-2 text-sm text-blue-700">Review imported narration suggestions</button>}
      {showSuggestions&&<ImportTagSuggestions transactionIds={suggestionIds} onClose={()=>setShowSuggestions(false)}/>}
    </div>
  );
}
