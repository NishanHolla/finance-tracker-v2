'use client';

import { useMemo, useState } from 'react';
import { GridColDef, GridActionsCellItem } from '@mui/x-data-grid';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { FinancialAccount, InstrumentType } from '../types';
import { apiClient } from '../lib/api';
import AccountForm from './AccountForm';
import SearchableDataGrid from './SearchableDataGrid';

export default function WalletsTab({
  accounts,
  onRefresh,
}: {
  accounts: FinancialAccount[];
  onRefresh: () => void;
}) {
  const wallets = useMemo(
    () => accounts.filter((a) => a.account_type === 'WALLET'),
    [accounts]
  );

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinancialAccount | null>(null);

  const total = useMemo(
    () => wallets.reduce((sum, w) => sum + Number(w.current_balance ?? w.min_balance ?? 0), 0),
    [wallets]
  );

  const handleDelete = async (account: FinancialAccount) => {
    if (!window.confirm(`Delete wallet "${account.instrument?.instrumentDisplayName}"?`)) return;
    try {
      await apiClient.deleteAccount(account.account_id);
      onRefresh();
    } catch (err: any) {
      alert('Failed to delete: ' + err.message);
    }
  };

  const rows = useMemo(
    () =>
      wallets.map((w) => ({
        id: w.account_id,
        name: w.instrument?.instrumentDisplayName || w.product_name,
        provider: w.bank,
        product: w.product_name,
        balance: Number(w.current_balance ?? w.min_balance ?? 0),
        status: w.is_active ? 'Active' : 'Inactive',
        raw: w,
      })),
    [wallets]
  );

  const columns: GridColDef[] = [
    { field: 'name', headerName: 'Wallet', flex: 1.2, minWidth: 150 },
    { field: 'provider', headerName: 'Provider', flex: 1, minWidth: 120 },
    { field: 'product', headerName: 'Product', flex: 1, minWidth: 120 },
    {
      field: 'balance',
      headerName: 'Balance',
      width: 140,
      type: 'number',
      valueFormatter: (value: number) => `₹${Number(value).toLocaleString()}`,
    },
    { field: 'status', headerName: 'Status', width: 100 },
    {
      field: 'actions',
      type: 'actions',
      headerName: 'Actions',
      width: 100,
      getActions: (params) => [
        <GridActionsCellItem
          key="edit"
          icon={<EditIcon />}
          label="Edit"
          onClick={() => {
            setEditingAccount(params.row.raw);
            setShowCreateForm(true);
          }}
        />,
        <GridActionsCellItem
          key="delete"
          icon={<DeleteIcon />}
          label="Delete"
          onClick={() => handleDelete(params.row.raw)}
        />,
      ],
    },
  ];

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Wallets</h2>
          <p className="text-sm text-gray-600">
            Money in wallets · Total{' '}
            <span className="font-semibold text-gray-900">₹{total.toLocaleString()}</span>
          </p>
        </div>
        <button
          onClick={() => {
            setEditingAccount(null);
            setShowCreateForm(true);
          }}
          className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 transition-colors text-sm font-medium"
        >
          Add Wallet
        </button>
      </div>

      {(showCreateForm || editingAccount) && (
        <AccountForm
          onClose={() => {
            setShowCreateForm(false);
            setEditingAccount(null);
          }}
          onSuccess={() => {
            setShowCreateForm(false);
            setEditingAccount(null);
            onRefresh();
          }}
          account={editingAccount || undefined}
          isEdit={!!editingAccount}
          lockedKind={InstrumentType.WALLET}
        />
      )}

      <SearchableDataGrid
        rows={rows}
        columns={columns}
        emptyMessage="No wallets yet. Click Add Wallet to create one."
      />
    </div>
  );
}
