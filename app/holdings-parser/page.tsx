'use client';

import { workspaceFetch } from '@/lib/workspaces/client';

import Link from 'next/link';
import StatementArchiveOptions,{emptyArchiveChoice} from '../components/StatementArchiveOptions';
import StatementViewer from '../components/StatementViewer';
import { useEffect, useState } from 'react';
import { apiClient } from '../lib/api';
import { FinancialAccount } from '../types';

type HoldingRow = {
  isin: string;
  scrip_name: string;
  quantity: string;
  free_qty: string;
  rate: string;
  valuation: string;
  as_of_date: string;
};

type HoldingsReport = {
  broker: string;
  ucc: string;
  holder_name: string;
  pan: string;
  boid: string;
  report_date_till: string;
  holdings: HoldingRow[];
};

export default function HoldingsParserPage() {
  const [archive,setArchive]=useState(emptyArchiveChoice);
  const [savedStatement,setSavedStatement]=useState<any>(null);
  const [viewOriginal,setViewOriginal]=useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<HoldingsReport | null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [targetAccountId, setTargetAccountId] = useState('');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .getAccounts()
      .then((res) => {
        const demat = res.accounts.filter((a) => a.account_type === 'DEMAT');
        setAccounts(demat);
        if (demat.length === 1) setTargetAccountId(String(demat[0].account_id));
      })
      .catch(() => setAccounts([]));
  }, []);

  const parseHoldings = async () => {
    if (!file) {
      setError('Choose a holdings PDF first.');
      return;
    }
    setSavedStatement(null);
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('saveOriginal',String(archive.saveOriginal));formData.append('accountId',targetAccountId);formData.append('name',archive.name);formData.append('periodStart',archive.periodStart);formData.append('periodEnd',archive.periodEnd);
      const response = await workspaceFetch('/api/holdings-parser/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      if(data.statement)setSavedStatement(data.statement);
      if (!response.ok) throw new Error(data.error || 'Failed to parse PDF');
      setReport(data);
      setMessage(`Parsed ${data.holdings?.length ?? 0} holding(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse holdings');
    } finally {
      setLoading(false);
    }
  };

  const updateHolding = (index: number, field: keyof HoldingRow, value: string) => {
    setReport((current) => {
      if (!current) return current;
      const holdings = current.holdings.map((row, i) =>
        i === index ? { ...row, [field]: value } : row
      );
      return { ...current, holdings };
    });
  };

  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');

  const importHoldings = async () => {
    if (!report?.holdings) {
      setError('Parse a holdings report first.');
      return;
    }
    if (!targetAccountId) {
      setError('Select a demat account to import into.');
      return;
    }
    if (importMode === 'replace' && !window.confirm('Replace this demat account with the complete statement? Saved positions missing from this report will be removed.')) return;
    setImporting(true);
    setError(null);
    try {
      const result = await apiClient.importHoldings({
        accountId: parseInt(targetAccountId, 10),
        holdings: report.holdings,
        mode: importMode,
      });
      setMessage(
        `Imported ${result.count} holding(s). Portfolio value ₹${result.totalValuation.toLocaleString()}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const totalValuation =
    report?.holdings.reduce((sum, h) => sum + (parseFloat(h.valuation) || 0), 0) ?? 0;

  return (
    <div className="min-h-screen bg-gray-50">
      {viewOriginal&&savedStatement&&<StatementViewer id={savedStatement.id} onClose={()=>setViewOriginal(false)}/>}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Holdings Parser</h1>
            <p className="mt-2 text-gray-600">
              Parse demat holdings PDFs (e.g. Upstox) and import scrips into a demat account.
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Dashboard
            </Link>
            <Link
              href="/statement-parser"
              className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Statement Parser
            </Link>
          </div>
        </div>

        <div className="bg-white shadow rounded-lg p-6 space-y-6">
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-end">
            <div className="flex-1 w-full">
              <label className="block text-sm font-medium text-gray-700 mb-1">Holdings PDF</label>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="w-full text-sm text-gray-900"
              />
            </div>
            <button
              onClick={parseHoldings}
              disabled={loading || !file}
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 text-sm font-medium"
            >
              {loading ? 'Parsing...' : 'Parse PDF'}
            </button>
          </div>

          <StatementArchiveOptions value={archive} onChange={setArchive} filename={file?.name}/>
          {savedStatement&&<div className="flex flex-wrap items-center gap-3 rounded border border-green-200 bg-green-50 p-3 text-sm text-gray-900"><span>Original saved as <b>{savedStatement.name}</b>.</span><button onClick={()=>setViewOriginal(true)} className="text-blue-700 underline">View original</button><Link href="/?tab=statements" className="text-blue-700 underline">Statements library</Link></div>}
          {error && (
            <div className="p-3 bg-red-100 border border-red-400 text-red-700 rounded text-sm">{error}</div>
          )}
          {message && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded text-sm">
              {message}
            </div>
          )}

          {report && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                <div>
                  <p className="text-gray-500">Broker</p>
                  <p className="font-medium text-gray-900">{report.broker || '—'}</p>
                </div>
                <div>
                  <p className="text-gray-500">UCC</p>
                  <p className="font-medium text-gray-900">{report.ucc || '—'}</p>
                </div>
                <div>
                  <p className="text-gray-500">BOID</p>
                  <p className="font-medium text-gray-900">{report.boid || '—'}</p>
                </div>
                <div>
                  <p className="text-gray-500">As of</p>
                  <p className="font-medium text-gray-900">{report.report_date_till || '—'}</p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-end border-t pt-4">
                <div className="flex-1 w-full">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Import into demat account *
                  </label>
                  <select
                    value={targetAccountId}
                    onChange={(e) => setTargetAccountId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white"
                  >
                    <option value="">Select demat account</option>
                    {accounts.map((a) => (
                      <option key={a.account_id} value={a.account_id}>
                        {a.instrument?.instrumentDisplayName || a.product_name} — {a.bank}
                      </option>
                    ))}
                  </select>
                  {accounts.length === 0 && (
                    <p className="text-xs text-amber-600 mt-1">
                      Create a Demat account from the dashboard first.
                    </p>
                  )}
                </div>
                <div className="text-sm text-gray-700">
                  Total valuation:{' '}
                  <span className="font-semibold text-gray-900">₹{totalValuation.toLocaleString()}</span>
                </div>
                <button
                  onClick={importHoldings}
                  disabled={importing || !targetAccountId || (importMode === 'merge' && !report.holdings.length)}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-50 text-sm font-medium"
                >
                  {importing ? 'Importing...' : 'Import Holdings'}
                </button>
              </div>

              <label className="block text-sm text-gray-700">
                Import mode
                <select value={importMode} onChange={e => setImportMode(e.target.value as 'replace' | 'merge')} className="ml-3 rounded border border-gray-300 bg-white px-3 py-2">
                  <option value="replace">Full statement — replace saved positions</option>
                  <option value="merge">Partial update — keep other positions</option>
                </select>
                <p className="mt-2">Full statements remove positions absent from the report. Use partial update for individual positions.</p>
              </label>
              <div className="overflow-x-auto border border-gray-200 rounded-lg">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">ISIN</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">Scrip</th>
                      <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Qty</th>
                      <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Rate</th>
                      <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">Valuation</th>
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">As of</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {report.holdings.map((row, index) => (
                      <tr key={`${row.isin}-${index}`}>
                        <td className="px-3 py-2">
                          <input
                            className="w-28 px-1 py-0.5 border border-transparent hover:border-gray-300 rounded text-gray-900"
                            value={row.isin}
                            onChange={(e) => updateHolding(index, 'isin', e.target.value)}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            className="w-full min-w-[160px] px-1 py-0.5 border border-transparent hover:border-gray-300 rounded text-gray-900"
                            value={row.scrip_name}
                            onChange={(e) => updateHolding(index, 'scrip_name', e.target.value)}
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            className="w-20 px-1 py-0.5 border border-transparent hover:border-gray-300 rounded text-right text-gray-900"
                            value={row.quantity}
                            onChange={(e) => updateHolding(index, 'quantity', e.target.value)}
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            className="w-24 px-1 py-0.5 border border-transparent hover:border-gray-300 rounded text-right text-gray-900"
                            value={row.rate}
                            onChange={(e) => updateHolding(index, 'rate', e.target.value)}
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            className="w-28 px-1 py-0.5 border border-transparent hover:border-gray-300 rounded text-right text-gray-900"
                            value={row.valuation}
                            onChange={(e) => updateHolding(index, 'valuation', e.target.value)}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            className="w-28 px-1 py-0.5 border border-transparent hover:border-gray-300 rounded text-gray-900"
                            value={row.as_of_date}
                            onChange={(e) => updateHolding(index, 'as_of_date', e.target.value)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
