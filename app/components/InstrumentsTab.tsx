'use client';

import { useMemo, useState } from 'react';
import { GridColDef, GridActionsCellItem } from '@mui/x-data-grid';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import FileUploadOutlined from '@mui/icons-material/FileUploadOutlined';
import { FinancialAccount } from '../types';
import { apiClient } from '../lib/api';
import PaymentInstruments from './PaymentInstruments';
import AccountForm from './AccountForm';
import SearchableDataGrid from './SearchableDataGrid';

export default function InstrumentsTab({
  accounts,
  onRefresh,
}: {
  accounts: FinancialAccount[];
  onRefresh: () => void;
}) {
  const [section,setSection]=useState('accounts');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinancialAccount | null>(null);

  const handleDelete = async (account: FinancialAccount) => {
    if (
      !window.confirm(
        `Delete "${account.instrument?.instrumentDisplayName || account.product_name}"? Related data may block delete if EMIs/goals/holdings exist.`
      )
    ) {
      return;
    }
    try {
      await apiClient.deleteAccount(account.account_id);
      onRefresh();
    } catch (err: any) {
      alert('Failed to delete account: ' + err.message);
    }
  };

  const rows = useMemo(
    () =>
      accounts.map((a) => ({
        id: a.account_id,
        displayName: a.instrument?.instrumentDisplayName || a.product_name,
        bank: a.bank,
        product: a.product_name,
        kind: a.account_type,
        status: a.is_active ? 'Active' : 'Inactive',
        balance: a.current_balance ?? a.min_balance ?? null,
        creditLimit: a.credit_limit ?? null,
        interestRate: a.interest_rate ?? null,
        raw: a,
      })),
    [accounts]
  );

  const columns: GridColDef[] = [
    { field: 'displayName', headerName: 'Name', flex: 1.2, minWidth: 160 },
    { field: 'bank', headerName: 'Bank / Provider', flex: 1, minWidth: 120 },
    { field: 'product', headerName: 'Product', flex: 1, minWidth: 120 },
    { field: 'kind', headerName: 'Kind', width: 110 },
    { field: 'status', headerName: 'Status', width: 100 },
    {
      field: 'balance',
      headerName: 'Balance / Principal',
      width: 150,
      type: 'number',
      valueFormatter: (value: number | null) =>
        value == null ? '—' : `₹${Number(value).toLocaleString()}`,
    },
    {
      field: 'creditLimit',
      headerName: 'Credit Limit',
      width: 130,
      type: 'number',
      valueFormatter: (value: number | null) =>
        value == null ? '—' : `₹${Number(value).toLocaleString()}`,
    },
    {
      field: 'actions',
      type: 'actions',
      headerName: 'Actions',
      width: 140,
      getActions: (params) => [
        ...((params.row.raw.account_type==='CREDIT'||params.row.raw.account_type==='BANK'&&params.row.raw.is_active)?[<GridActionsCellItem key="upload" icon={<FileUploadOutlined/>} label="Bulk upload statements" onClick={()=>{window.location.href=`/statement-parser?accountId=${params.row.raw.account_id}${params.row.raw.account_type==='CREDIT'?'&type=credit-card':''}`;}}/>]:[]),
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
          <h2 className="text-xl font-semibold text-gray-900">Accounts & cards</h2>
          <p className="text-sm text-gray-600">Your accounts, payment cards and financial relationships, in one place.</p>
        </div>
        <button
          onClick={() => {
            setEditingAccount(null);
            setShowCreateForm(true);
          }}
          className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 transition-colors text-sm font-medium"
        >
          Add Account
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
        />
      )}

      <div className="account-view-tabs" role="group" aria-label="Accounts view">{[['accounts','Account register'],['cards','Payment cards']].map(([key,label])=><button key={key} aria-pressed={section===key} onClick={()=>setSection(key)} className={section===key?'is-active':''}>{label}{key==='accounts'&&<span>{accounts.length}</span>}</button>)}</div>
      {section==='cards'?<PaymentInstruments />:<SearchableDataGrid
        rows={rows}
        columns={columns}
        emptyMessage="No accounts yet. Add an account to get started."
      />}
    </div>
  );
}
