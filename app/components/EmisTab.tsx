'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '../lib/api';
import { Emi, FinancialAccount } from '../types';

export default function EmisTab() {
  const [emis, setEmis] = useState<Emi[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    accountId: '',
    principal: '',
    emiAmount: '',
    totalMonths: '',
    startDate: new Date().toISOString().slice(0, 10),
    paymentsMade: '0',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [emisRes, accountsRes] = await Promise.all([
        apiClient.getEmis(),
        apiClient.getAccounts(),
      ]);
      setEmis(emisRes.emis);
      setAccounts(
        accountsRes.accounts.filter(
          (a) => a.account_type === 'CREDIT' || a.account_type === 'LOAN'
        )
      );
    } catch (err: any) {
      setError(err.message || 'Failed to load EMIs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.createEmi({
        name: form.name,
        accountId: parseInt(form.accountId, 10),
        principal: parseFloat(form.principal),
        emiAmount: parseFloat(form.emiAmount),
        totalMonths: parseInt(form.totalMonths, 10),
        startDate: form.startDate,
        paymentsMade: parseInt(form.paymentsMade || '0', 10),
      });
      setShowForm(false);
      setForm({
        name: '',
        accountId: '',
        principal: '',
        emiAmount: '',
        totalMonths: '',
        startDate: new Date().toISOString().slice(0, 10),
        paymentsMade: '0',
      });
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to create EMI');
    }
  };

  const handlePay = async (emi: Emi) => {
    if (
      !window.confirm(
        `Record one EMI payment of ₹${emi.emiAmount.toLocaleString()} for "${emi.name}"?`
      )
    ) {
      return;
    }
    try {
      await apiClient.payEmi(emi.id);
      await load();
    } catch (err: any) {
      alert(err.message || 'Failed to record payment');
    }
  };

  const handleDelete = async (emi: Emi) => {
    if (!window.confirm(`Delete EMI "${emi.name}"?`)) return;
    try {
      await apiClient.deleteEmi(emi.id);
      await load();
    } catch (err: any) {
      alert(err.message || 'Failed to delete EMI');
    }
  };

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 mb-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">EMIs</h2>
          <p className="text-sm text-gray-600">
            Track EMIs on credit cards and loans. Remaining principal reduces available credit or
            loan balance.
          </p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 text-sm font-medium"
        >
          Add EMI
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded text-sm">
          {error}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-lg w-full mx-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Create EMI</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                <input
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. iPhone EMI"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Account (Credit / Loan) *
                </label>
                <select
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white"
                  value={form.accountId}
                  onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                  required
                >
                  <option value="">Select account</option>
                  {accounts.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.instrument?.instrumentDisplayName || a.product_name} ({a.account_type})
                    </option>
                  ))}
                </select>
                {accounts.length === 0 && (
                  <p className="text-xs text-amber-600 mt-1">
                    Add a credit card or loan account first from Instruments.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Principal *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.principal}
                    onChange={(e) => setForm({ ...form, principal: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">EMI Amount *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.emiAmount}
                    onChange={(e) => setForm({ ...form, emiAmount: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Total Months *
                  </label>
                  <input
                    type="number"
                    min="1"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.totalMonths}
                    onChange={(e) => setForm({ ...form, totalMonths: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Payments Made
                  </label>
                  <input
                    type="number"
                    min="0"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.paymentsMade}
                    onChange={(e) => setForm({ ...form, paymentsMade: e.target.value })}
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Start Date *</label>
                  <input
                    type="date"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 border border-gray-300 rounded-md bg-white text-gray-900 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-gray-600 text-center py-8">Loading...</p>
      ) : emis.length === 0 ? (
        <p className="text-gray-500 text-center py-12">
          No EMIs yet. Add one linked to a credit card or loan.
        </p>
      ) : (
        <div className="grid gap-4">
          {emis.map((emi) => (
            <div key={emi.id} className="border border-gray-200 rounded-lg p-4">
              <div className="flex flex-col sm:flex-row sm:justify-between gap-4">
                <div>
                  <h3 className="font-semibold text-gray-900">{emi.name}</h3>
                  <p className="text-sm text-gray-600">
                    {emi.account?.bank} — {emi.account?.product_name}{' '}
                    <span
                      className={`ml-1 px-2 py-0.5 rounded text-xs ${
                        emi.account?.account_type === 'CREDIT'
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-orange-100 text-orange-800'
                      }`}
                    >
                      {emi.account?.account_type}
                    </span>
                  </p>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                    <div>
                      <p className="text-gray-500">Remaining Principal</p>
                      <p className="font-semibold text-gray-900">
                        ₹{emi.remainingPrincipal.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Monthly EMI</p>
                      <p className="font-semibold text-gray-900">
                        ₹{emi.emiAmount.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Months Left</p>
                      <p className="font-semibold text-gray-900">{emi.monthsRemaining}</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Payments Left</p>
                      <p className="font-semibold text-gray-900">{emi.paymentsRemaining}</p>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    {emi.paymentsMade}/{emi.totalMonths} paid · Next due{' '}
                    {new Date(emi.nextDueDate).toLocaleDateString()}
                    {!emi.isActive && ' · Completed'}
                  </p>
                </div>
                <div className="flex sm:flex-col gap-2">
                  {emi.isActive && (
                    <button
                      onClick={() => handlePay(emi)}
                      className="px-3 py-1.5 text-sm bg-emerald-600 text-white rounded hover:bg-emerald-700"
                    >
                      Record Payment
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(emi)}
                    className="px-3 py-1.5 text-sm bg-red-600 text-white rounded hover:bg-red-700"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
