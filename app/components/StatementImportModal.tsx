'use client';

import { useState, useEffect } from 'react';
import { apiClient } from '../lib/api';
import { FinancialAccount } from '../types';

interface StatementTxnItem {
  id: number;
  date: string;
  description: string;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  amount: number;
  direction: 'DEBIT' | 'CREDIT';
  account_name: string;
  calculated_id: string;
  is_duplicate: boolean;
}

interface StatementImportModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export default function StatementImportModal({ onClose, onSuccess }: StatementImportModalProps) {
  const [financialAccounts, setFinancialAccounts] = useState<FinancialAccount[]>([]);
  const [targetAccountId, setTargetAccountId] = useState<number | ''>('');
  
  const [statementAccounts, setStatementAccounts] = useState<string[]>([]);
  const [selectedStatementAccount, setSelectedStatementAccount] = useState<string>('ALL');
  
  const [transactions, setTransactions] = useState<StatementTxnItem[]>([]);
  const [selectedTxnIds, setSelectedTxnIds] = useState<Set<string>>(new Set());
  
  const [duplicateCount, setDuplicateCount] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  
  const [loading, setLoading] = useState<boolean>(true);
  const [importing, setImporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    loadFinancialAccounts();
    loadStatementTransactions('ALL');
  }, []);

  useEffect(() => {
    if (targetAccountId) loadStatementTransactions(selectedStatementAccount);
  }, [targetAccountId]);

  const loadFinancialAccounts = async () => {
    try {
      const data = await apiClient.getAccounts({ active: true });
      // Statement imports only go to bank accounts
      const importable = data.accounts.filter(
        (a) => a.account_type === 'BANK'
      );
      setFinancialAccounts(importable);
      setTargetAccountId('');
    } catch (err: any) {
      console.error('Error loading financial accounts:', err);
      setFinancialAccounts([]);
      setTargetAccountId('');
    }
  };

  const loadStatementTransactions = async (stmtAccount: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getStatementTransactions({
        account_name: stmtAccount === 'ALL' ? undefined : stmtAccount,
        exclude_existing: true,
        target_account_id: targetAccountId ? Number(targetAccountId) : undefined,
      });

      setTransactions(res.transactions);
      setStatementAccounts(res.accounts);
      setDuplicateCount(res.duplicate_count);
      setTotalCount(res.total_count);

      // Pre-select all available non-duplicate transactions
      const allIds = new Set(res.transactions.map((t) => t.calculated_id));
      setSelectedTxnIds(allIds);
    } catch (err: any) {
      setError(err?.message || 'Failed to load statement transactions');
    } finally {
      setLoading(false);
    }
  };

  const handleStatementAccountChange = (accName: string) => {
    setSelectedStatementAccount(accName);
    loadStatementTransactions(accName);
  };

  const toggleSelectAll = () => {
    if (selectedTxnIds.size === transactions.length) {
      setSelectedTxnIds(new Set());
    } else {
      setSelectedTxnIds(new Set(transactions.map((t) => t.calculated_id)));
    }
  };

  const toggleSelect = (calculatedId: string) => {
    const next = new Set(selectedTxnIds);
    if (next.has(calculatedId)) {
      next.delete(calculatedId);
    } else {
      next.add(calculatedId);
    }
    setSelectedTxnIds(next);
  };

  const handleImport = async () => {
    if (!targetAccountId) {
      setError('Please select a target financial account to import transactions into.');
      return;
    }

    if (selectedTxnIds.size === 0) {
      setError('Please select at least one transaction to import.');
      return;
    }

    setImporting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const selectedTxns = transactions.filter((t) => selectedTxnIds.has(t.calculated_id));

      const payload = {
        target_account_id: Number(targetAccountId),
        transactions: selectedTxns.map((t) => ({
          statement_id: t.id,
          date: t.date,
          description: t.description,
          amount: t.amount,
          direction: t.direction,
          calculated_id: t.calculated_id,
          account_name: t.account_name,
        })),
      };

      const res = await apiClient.importStatementTransactions(payload);
      setSuccessMsg(`Imported ${res.count} transaction(s); skipped ${res.skipped} duplicate(s).`);
      
      // Reload statement transactions to refresh duplicate comparison
      await loadStatementTransactions(selectedStatementAccount);
      setTimeout(() => {
        onSuccess();
      }, 1000);
    } catch (err: any) {
      setError(err?.message || 'Failed to import transactions.');
    } finally {
      setImporting(false);
    }
  };

  const isAllSelected = transactions.length > 0 && selectedTxnIds.size === transactions.length;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black bg-opacity-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Import Transactions from Statement DB</h2>
            <p className="text-sm text-gray-600">
              Choose a bank account, then select transactions to import.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-2 rounded-full hover:bg-gray-200 transition-colors"
            title="Close"
          >
            ✕
          </button>
        </div>

        {/* Filter and Target Controls */}
        <div className="p-6 border-b border-gray-100 bg-white grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Statement Account Filter
            </label>
            <select
              value={selectedStatementAccount}
              onChange={(e) => handleStatementAccountChange(e.target.value)}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="ALL">All Statement Accounts ({statementAccounts.length})</option>
              {statementAccounts.map((acc) => (
                <option key={acc} value={acc}>
                  {acc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Destination bank account <span className="text-red-500">*</span>
            </label>
            <select
              value={targetAccountId}
              onChange={(e) => setTargetAccountId(e.target.value ? Number(e.target.value) : '')}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="">-- Select bank --</option>
              {financialAccounts.map((acc) => (
                <option key={acc.account_id} value={acc.account_id}>
                  {(acc.instrument?.instrumentDisplayName || acc.product_name)} — {acc.bank} (
                  {acc.account_type === 'CREDIT' ? 'Credit Card' : 'Bank'})
                </option>
              ))}
            </select>
            {financialAccounts.length === 0 && (
              <p className="text-xs text-amber-600 mt-1">
                No bank accounts found. Create one on the dashboard first.
              </p>
            )}
          </div>
        </div>

        {/* Info Banner & Alerts */}
        <div className="px-6 pt-4">
          {duplicateCount > 0 && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <svg className="w-4 h-4 text-amber-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>
                  <strong>{duplicateCount} duplicate transaction(s)</strong> were automatically detected based on calculated IDs and hidden.
                </span>
              </span>
            </div>
          )}

          {error && (
            <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-3 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
              {successMsg}
            </div>
          )}
        </div>

        {/* Transactions Table Body */}
        <div className="p-6 pt-2 flex-1 overflow-y-auto min-h-[250px]">
          {loading ? (
            <div className="py-16 text-center text-gray-500">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-2"></div>
              <p>Fetching statement transactions & comparing calculated IDs...</p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="py-16 text-center border-2 border-dashed border-gray-200 rounded-lg">
              <p className="text-gray-500 font-medium text-lg">No new transactions available to import</p>
              <p className="text-gray-400 text-sm mt-1">
                {duplicateCount > 0
                  ? 'All statement transactions from this account have already been added.'
                  : 'No statement transactions found in database for the selected account.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto border border-gray-200 rounded-lg">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left w-12">
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                        title="Select/Deselect All"
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Date
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Description
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Type
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      Amount
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Statement Account
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      Calculated ID
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {transactions.map((txn) => {
                    const isSelected = selectedTxnIds.has(txn.calculated_id);
                    return (
                      <tr
                        key={txn.calculated_id}
                        className={`hover:bg-blue-50/50 transition-colors ${isSelected ? 'bg-blue-50/30' : ''}`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(txn.calculated_id)}
                            className="h-4 w-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 font-medium">
                          {txn.date}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-900 max-w-xs truncate" title={txn.description}>
                          {txn.description}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold ${
                              txn.direction === 'DEBIT'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-green-100 text-green-800'
                            }`}
                          >
                            {txn.direction}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-right font-semibold">
                          <span className={txn.direction === 'DEBIT' ? 'text-red-600' : 'text-green-600'}>
                            {txn.direction === 'DEBIT' ? '-' : '+'}₹{txn.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-600">
                          {txn.account_name}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs font-mono text-gray-400" title={txn.calculated_id}>
                          {txn.calculated_id.slice(0, 14)}...
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-gray-600">
            <span>
              <strong>{selectedTxnIds.size}</strong> of <strong>{transactions.length}</strong> selected
            </span>
            {transactions.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAll}
                className="text-xs text-blue-600 hover:text-blue-800 underline font-medium"
              >
                {isAllSelected ? 'Deselect All' : 'Select All'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || selectedTxnIds.size === 0 || !targetAccountId}
              className="rounded-md bg-green-600 px-5 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {importing ? 'Importing...' : `Import ${selectedTxnIds.size} Transaction(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
