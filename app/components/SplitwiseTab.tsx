'use client';

import { useMemo, useState } from 'react';
import { GridColDef, GridActionsCellItem } from '@mui/x-data-grid';
import DeleteIcon from '@mui/icons-material/Delete';
import { SplitwiseEntry, SplitwiseDirection } from '../types';
import { apiClient } from '../lib/api';
import SearchableDataGrid from './SearchableDataGrid';

export default function SplitwiseTab({
  entries,
  summary,
  onRefresh,
}: {
  entries: SplitwiseEntry[];
  summary: { iOwe: number; theyOwe: number; net: number };
  onRefresh: () => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    personName: '',
    direction: 'THEY_OWE' as SplitwiseDirection,
    amount: '',
    notes: '',
    entryDate: new Date().toISOString().slice(0, 10),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await apiClient.createSplitwiseEntry({
        personName: form.personName.trim(),
        direction: form.direction,
        amount: parseFloat(form.amount),
        notes: form.notes.trim() || undefined,
        entryDate: form.entryDate,
      });
      setShowForm(false);
      setForm({
        personName: '',
        direction: 'THEY_OWE',
        amount: '',
        notes: '',
        entryDate: new Date().toISOString().slice(0, 10),
      });
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleSettle = async (entry: SplitwiseEntry) => {
    const verb =
      entry.direction === 'I_OWE'
        ? `Mark as paid to ${entry.personName}`
        : `Mark as paid by ${entry.personName}`;
    if (
      !window.confirm(
        `${verb} (₹${entry.amount.toLocaleString()}) and remove this note?`
      )
    ) {
      return;
    }
    try {
      await apiClient.deleteSplitwiseEntry(entry.id);
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to delete');
    }
  };

  const rows = useMemo(
    () =>
      entries.map((e) => ({
        id: e.id,
        person: e.personName,
        type: e.direction === 'I_OWE' ? 'I owe them' : 'They owe me',
        direction: e.direction,
        amount: e.amount,
        notes: e.notes || '',
        date: e.entryDate,
        raw: e,
      })),
    [entries]
  );

  const columns: GridColDef[] = [
    { field: 'person', headerName: 'Person', flex: 1, minWidth: 140 },
    { field: 'type', headerName: 'Type', width: 140 },
    {
      field: 'amount',
      headerName: 'Amount',
      width: 130,
      type: 'number',
      valueFormatter: (value: number) => `₹${Number(value).toLocaleString()}`,
    },
    {
      field: 'date',
      headerName: 'Date',
      width: 120,
      valueFormatter: (value: string) => new Date(value).toLocaleDateString(),
    },
    { field: 'notes', headerName: 'Notes', flex: 1.2, minWidth: 160 },
    {
      field: 'actions',
      type: 'actions',
      headerName: 'Settle',
      width: 100,
      getActions: (params) => [
        <GridActionsCellItem
          key="settle"
          icon={<DeleteIcon />}
          label="Settled — delete"
          onClick={() => handleSettle(params.row.raw)}
        />,
      ],
    },
  ];

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4 mb-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Splitwise</h2>
          <p className="text-sm text-gray-600">
            Track money you borrowed or money others owe you. Delete an entry once it&apos;s settled.
          </p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 text-sm font-medium"
        >
          Add Note
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-xs font-medium text-red-700">I owe</p>
          <p className="text-2xl font-bold text-red-800 mt-1">₹{summary.iOwe.toLocaleString()}</p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-medium text-emerald-700">Others owe me</p>
          <p className="text-2xl font-bold text-emerald-800 mt-1">
            ₹{summary.theyOwe.toLocaleString()}
          </p>
        </div>
        <div
          className={`rounded-lg border p-4 ${
            summary.net >= 0
              ? 'border-blue-200 bg-blue-50'
              : 'border-amber-200 bg-amber-50'
          }`}
        >
          <p
            className={`text-xs font-medium ${
              summary.net >= 0 ? 'text-blue-700' : 'text-amber-700'
            }`}
          >
            Net (them − me)
          </p>
          <p
            className={`text-2xl font-bold mt-1 ${
              summary.net >= 0 ? 'text-blue-800' : 'text-amber-800'
            }`}
          >
            ₹{Math.abs(summary.net).toLocaleString()}
            <span className="text-sm font-medium ml-1">
              {summary.net >= 0 ? 'in my favour' : 'I owe overall'}
            </span>
          </p>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Add Splitwise note</h3>
            {error && (
              <div className="mb-3 p-2 bg-red-100 border border-red-300 text-red-700 rounded text-sm">
                {error}
              </div>
            )}
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Person *</label>
                <input
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  value={form.personName}
                  onChange={(e) => setForm({ ...form, personName: e.target.value })}
                  placeholder="Name"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Type *</label>
                <select
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white"
                  value={form.direction}
                  onChange={(e) =>
                    setForm({ ...form, direction: e.target.value as SplitwiseDirection })
                  }
                >
                  <option value="THEY_OWE">They owe me</option>
                  <option value="I_OWE">I owe them</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Amount *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                <input
                  type="date"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  value={form.entryDate}
                  onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                <textarea
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional — dinner, trip, etc."
                />
              </div>
              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 border border-gray-300 rounded-md bg-white text-gray-900 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SearchableDataGrid
        rows={rows}
        columns={columns}
        emptyMessage="No IOUs yet. Add a note when someone owes you or you owe someone."
      />
    </div>
  );
}
