'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../lib/api';
import { FinancialAccount, Goal } from '../types';

export default function GoalsTab() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [contributeGoal, setContributeGoal] = useState<Goal | null>(null);
  const [contributeAmount, setContributeAmount] = useState('');
  const [contributeMonthly, setContributeMonthly] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    accountId: '',
    targetAmount: '',
    tenureMonths: '',
    monthlyExpected: '',
    savedTillNow: '0',
  });

  const previewRequired = useMemo(() => {
    const target = parseFloat(form.targetAmount) || 0;
    const saved = parseFloat(form.savedTillNow) || 0;
    const months = parseInt(form.tenureMonths, 10) || 1;
    const remaining = Math.max(0, target - saved);
    return Math.round((remaining / months) * 100) / 100;
  }, [form.targetAmount, form.savedTillNow, form.tenureMonths]);

  const previewRecalcTenure = useMemo(() => {
    const monthly = parseFloat(form.monthlyExpected);
    if (!monthly || monthly <= 0 || monthly >= previewRequired) return null;
    const target = parseFloat(form.targetAmount) || 0;
    const saved = parseFloat(form.savedTillNow) || 0;
    const remaining = Math.max(0, target - saved);
    return Math.ceil(remaining / monthly);
  }, [form.monthlyExpected, form.targetAmount, form.savedTillNow, previewRequired]);

  const load = async () => {
    setLoading(true);
    try {
      const [goalsRes, accountsRes] = await Promise.all([
        apiClient.getGoals(),
        apiClient.getAccounts(),
      ]);
      setGoals(goalsRes.goals);
      setAccounts(
        accountsRes.accounts.filter(
          (a) =>
            a.account_type !== 'CREDIT' &&
            a.account_type !== 'LOAN' &&
            a.account_type !== 'DEMAT' &&
            a.account_type !== 'GOLD' &&
            a.account_type !== 'FD'
        )
      );
    } catch (err: any) {
      setError(err.message || 'Failed to load goals');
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
      await apiClient.createGoal({
        name: form.name,
        accountId: parseInt(form.accountId, 10),
        targetAmount: parseFloat(form.targetAmount),
        tenureMonths: parseInt(form.tenureMonths, 10),
        monthlyExpected: form.monthlyExpected
          ? parseFloat(form.monthlyExpected)
          : undefined,
        savedTillNow: form.savedTillNow ? parseFloat(form.savedTillNow) : 0,
      });
      setShowForm(false);
      setForm({
        name: '',
        accountId: '',
        targetAmount: '',
        tenureMonths: '',
        monthlyExpected: '',
        savedTillNow: '0',
      });
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to create goal');
    }
  };

  const handleContribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contributeGoal) return;
    try {
      await apiClient.contributeToGoal(
        contributeGoal.id,
        parseFloat(contributeAmount),
        contributeMonthly ? parseFloat(contributeMonthly) : undefined
      );
      setContributeGoal(null);
      setContributeAmount('');
      setContributeMonthly('');
      await load();
    } catch (err: any) {
      alert(err.message || 'Failed to add contribution');
    }
  };

  const handleDelete = async (goal: Goal) => {
    if (!window.confirm(`Delete goal "${goal.name}"?`)) return;
    try {
      await apiClient.deleteGoal(goal.id);
      await load();
    } catch (err: any) {
      alert(err.message || 'Failed to delete goal');
    }
  };

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 mb-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Goals</h2>
          <p className="text-sm text-gray-600">
            Savings goals linked to bank accounts. Progress is tracked per goal and does not change
            account balances elsewhere.
          </p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 text-sm font-medium"
        >
          Add Goal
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
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Create Goal</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                <input
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Emergency Fund"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Bank Account *</label>
                <select
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white"
                  value={form.accountId}
                  onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                  required
                >
                  <option value="">Select account</option>
                  {accounts.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.instrument?.instrumentDisplayName || a.product_name} — {a.bank}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  Multiple goals can share one account; each tracks its own saved amount.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Target Amount *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.targetAmount}
                    onChange={(e) => setForm({ ...form, targetAmount: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Tenure (months) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.tenureMonths}
                    onChange={(e) => setForm({ ...form, tenureMonths: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Saved Till Now
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.savedTillNow}
                    onChange={(e) => setForm({ ...form, savedTillNow: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Expected / month
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                    value={form.monthlyExpected}
                    onChange={(e) => setForm({ ...form, monthlyExpected: e.target.value })}
                    placeholder={previewRequired ? String(previewRequired) : ''}
                  />
                </div>
              </div>
              {previewRequired > 0 && (
                <p className="text-sm text-gray-600">
                  Required monthly to hit tenure:{' '}
                  <strong>₹{previewRequired.toLocaleString()}</strong>
                </p>
              )}
              {previewRecalcTenure != null && (
                <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                  Monthly amount is below required. Tenure will auto-adjust to about{' '}
                  <strong>{previewRecalcTenure} months</strong>.
                </p>
              )}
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

      {contributeGoal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              Add to {contributeGoal.name}
            </h3>
            <form onSubmit={handleContribute} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Amount *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  value={contributeAmount}
                  onChange={(e) => setContributeAmount(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  New monthly expected (optional)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  value={contributeMonthly}
                  onChange={(e) => setContributeMonthly(e.target.value)}
                  placeholder={`Current: ${contributeGoal.monthlyExpected}`}
                />
                <p className="text-xs text-gray-500 mt-1">
                  If lower than required, tenure is recalculated automatically.
                </p>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setContributeGoal(null)}
                  className="px-4 py-2 border border-gray-300 rounded-md bg-white text-gray-900 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 text-white rounded-md hover:bg-emerald-700"
                >
                  Add Contribution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-gray-600 text-center py-8">Loading...</p>
      ) : goals.length === 0 ? (
        <p className="text-gray-500 text-center py-12">
          No goals yet. Create one linked to a bank account.
        </p>
      ) : (
        <div className="grid gap-4">
          {goals.map((goal) => (
            <div key={goal.id} className="border border-gray-200 rounded-lg p-4">
              <div className="flex flex-col sm:flex-row sm:justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-gray-900">{goal.name}</h3>
                    {!goal.isActive && (
                      <span className="px-2 py-0.5 text-xs rounded bg-green-100 text-green-800">
                        Completed
                      </span>
                    )}
                    {goal.needsRecalc && goal.isActive && (
                      <span className="px-2 py-0.5 text-xs rounded bg-amber-100 text-amber-800">
                        Behind pace
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-600">
                    Linked: {goal.account?.nickname || goal.account?.product_name} (
                    {goal.account?.bank})
                  </p>
                  <div className="mt-3 w-full bg-gray-100 rounded-full h-2.5">
                    <div
                      className="bg-blue-600 h-2.5 rounded-full"
                      style={{ width: `${Math.min(100, goal.progressPct)}%` }}
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{goal.progressPct}% complete</p>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                    <div>
                      <p className="text-gray-500">Saved till now</p>
                      <p className="font-semibold text-gray-900">
                        ₹{goal.savedTillNow.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Target</p>
                      <p className="font-semibold text-gray-900">
                        ₹{goal.targetAmount.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-gray-500">Tenure</p>
                      <p className="font-semibold text-gray-900">{goal.tenureMonths} mo</p>
                    </div>
                    <div>
                      <p className="text-gray-500">Expected next month</p>
                      <p className="font-semibold text-gray-900">
                        ₹{goal.savingsExpectedNextMonth.toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    Required monthly: ₹{goal.requiredMonthly.toLocaleString()} ·{' '}
                    {goal.monthsRemaining} months left · Ends{' '}
                    {new Date(goal.endDate).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex sm:flex-col gap-2">
                  {goal.isActive && (
                    <button
                      onClick={() => {
                        setContributeGoal(goal);
                        setContributeMonthly(String(goal.monthlyExpected));
                      }}
                      className="px-3 py-1.5 text-sm bg-emerald-600 text-white rounded hover:bg-emerald-700"
                    >
                      Add Savings
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(goal)}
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
