'use client';

import { workspaceFetch } from '@/lib/workspaces/client';

import { useEffect, useId, useState } from 'react';
import {type AccountSuggestion,providerSuggestions,productSuggestions,matchingProviders,matchingProducts,matchingAccounts,suggestedAccountName} from '@/lib/accounts/suggestions';
import { InvestmentType, InstrumentType, AccountType, FinancialAccount } from '../types';
import { apiClient } from '../lib/api';

interface AccountFormProps {
  onClose: () => void;
  onSuccess: () => void;
  account?: FinancialAccount;
  isEdit?: boolean;
  /** When set, kind is fixed and the Account kind picker is hidden. */
  lockedKind?: InstrumentType;
}

/** One account kind drives both instrument + account_type — no conflicting pickers. */
function resolveKind(account?: FinancialAccount): InstrumentType {
  if (account?.instrument?.instrumentType === InstrumentType.CREDIT_CARD || account?.account_type === AccountType.CREDIT) {
    return InstrumentType.CREDIT_CARD;
  }
  if (account?.instrument?.instrumentType === InstrumentType.LOAN || account?.account_type === AccountType.LOAN) {
    return InstrumentType.LOAN;
  }
  if (account?.instrument?.instrumentType === InstrumentType.DEMAT || account?.account_type === AccountType.DEMAT) {
    return InstrumentType.DEMAT;
  }
  if (account?.instrument?.instrumentType === InstrumentType.WALLET || account?.account_type === AccountType.WALLET) {
    return InstrumentType.WALLET;
  }
  if (account?.instrument?.instrumentType === InstrumentType.GOLD || account?.account_type === AccountType.GOLD) {
    return InstrumentType.GOLD;
  }
  if (account?.instrument?.instrumentType === InstrumentType.FD || account?.account_type === AccountType.FD) {
    return InstrumentType.FD;
  }
  return InstrumentType.BANK_ACCOUNT;
}

function accountTypeForKind(kind: InstrumentType): AccountType {
  switch (kind) {
    case InstrumentType.CREDIT_CARD:
      return AccountType.CREDIT;
    case InstrumentType.LOAN:
      return AccountType.LOAN;
    case InstrumentType.DEMAT:
      return AccountType.DEMAT;
    case InstrumentType.WALLET:
      return AccountType.WALLET;
    case InstrumentType.GOLD:
      return AccountType.GOLD;
    case InstrumentType.FD:
      return AccountType.FD;
    default:
      return AccountType.BANK;
  }
}

function providerLabel(kind: InstrumentType): string {
  switch (kind) {
    case InstrumentType.WALLET:
      return 'Provider';
    case InstrumentType.DEMAT:
      return 'Broker';
    case InstrumentType.GOLD:
      return 'Dealer / Source';
    default:
      return 'Bank';
  }
}

function productPlaceholder(kind: InstrumentType): string {
  switch (kind) {
    case InstrumentType.CREDIT_CARD:
      return 'e.g. Regalia Credit Card';
    case InstrumentType.LOAN:
      return 'e.g. Home Loan';
    case InstrumentType.DEMAT:
      return 'e.g. Upstox Demat';
    case InstrumentType.WALLET:
      return 'e.g. Paytm Wallet';
    case InstrumentType.GOLD:
      return 'e.g. 22K Jewellery / Coins';
    case InstrumentType.FD:
      return 'e.g. 1-Year Fixed Deposit';
    default:
      return 'e.g. Savings Account';
  }
}

export default function AccountForm({
  onClose,
  onSuccess,
  account,
  isEdit = false,
  lockedKind,
}: AccountFormProps) {
  const suggestionId=useId();
  const [savedSuggestions,setSavedSuggestions]=useState<AccountSuggestion[]>([]);
  const [suggestionError,setSuggestionError]=useState('');
  useEffect(()=>{const controller=new AbortController();workspaceFetch('/api/v1/accounts/suggestions',{signal:controller.signal}).then(async response=>{const data=await response.json();if(!response.ok)throw new Error();if(!controller.signal.aborted)setSavedSuggestions(data.accounts||[]);}).catch(()=>{if(!controller.signal.aborted)setSuggestionError('Saved suggestions are unavailable. You can still enter your account details.');});return()=>controller.abort();},[]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const initialKind = lockedKind ?? resolveKind(account);

  const [goldRate, setGoldRate] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    workspaceFetch('/api/v1/gold-rate', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (active) setGoldRate(data?.rate ? Number(data.rate.perGram) : null); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const [formData, setFormData] = useState({
    kind: initialKind,
    bank: account?.bank || '',
    productName: account?.product_name || '',
    network: account?.instrument?.network || '',
    displayName: account?.instrument?.instrumentDisplayName || '',
    ownerName: account?.ownerName||'',
    notes: '',
    openingBalance: ([InstrumentType.GOLD, InstrumentType.FD, InstrumentType.DEMAT].includes(initialKind) ? account?.current_balance : account?.opening_balance)?.toString() ?? '0',
    principal: account?.opening_balance?.toString() ?? '',
    credit_limit: account?.credit_limit?.toString() || '',
    interest_rate: account?.interest_rate?.toString() || '',
    statement_day: account?.statement_day?.toString() || '',
    grams: account?.grams?.toString() || '',
    maturity_date: account?.maturity_date
      ? account.maturity_date.slice(0, 10)
      : '',
  });

  const setField = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setError('');
  };

  const validateForm = () => {
    if (!formData.bank.trim() || !formData.productName.trim() || !formData.displayName.trim()) {
      setError('Please fill in provider, product name, and display name');
      return false;
    }

    if (formData.kind === InstrumentType.CREDIT_CARD) {
      if (!formData.credit_limit || !formData.interest_rate || !formData.statement_day) {
        setError('Credit cards require credit limit, interest rate, and statement day');
        return false;
      }
      const creditLimit = parseFloat(formData.credit_limit);
      const interestRate = parseFloat(formData.interest_rate);
      const statementDay = parseInt(formData.statement_day, 10);
      if (isNaN(creditLimit) || creditLimit <= 0) {
        setError('Credit limit must be a positive number');
        return false;
      }
      if (isNaN(interestRate) || interestRate < 0) {
        setError('Interest rate must be a non-negative number');
        return false;
      }
      if (isNaN(statementDay) || statementDay < 1 || statementDay > 31) {
        setError('Statement day must be between 1 and 31');
        return false;
      }
    }

    if (formData.kind === InstrumentType.BANK_ACCOUNT || formData.kind === InstrumentType.WALLET) {
      if (formData.openingBalance === '') {
        setError('Opening balance is required (use 0 if unknown)');
        return false;
      }
      const opening = parseFloat(formData.openingBalance);
      if (isNaN(opening)) {
        setError('Opening balance must be a number');
        return false;
      }
    }

    if (formData.kind === InstrumentType.LOAN) {
      if (!formData.principal) {
        setError('Loan accounts require opening principal');
        return false;
      }
      const principal = parseFloat(formData.principal);
      if (isNaN(principal) || principal <= 0) {
        setError('Principal must be a positive number');
        return false;
      }
      if (formData.interest_rate) {
        const interestRate = parseFloat(formData.interest_rate);
        if (isNaN(interestRate) || interestRate < 0) {
          setError('Interest rate must be a non-negative number');
          return false;
        }
      }
    }

    if (formData.kind === InstrumentType.GOLD) {
      if (!formData.grams || (goldRate == null && !formData.openingBalance)) {
        setError('Physical gold requires grams and current value');
        return false;
      }
      const grams = parseFloat(formData.grams);
      const value = parseFloat(formData.openingBalance);
      if (isNaN(grams) || grams <= 0) {
        setError('Grams must be a positive number');
        return false;
      }
      if (goldRate == null && (isNaN(value) || value < 0)) {
        setError('Current value must be a non-negative number');
        return false;
      }
    }

    if (formData.kind === InstrumentType.FD) {
      if (!formData.openingBalance) {
        setError('Fixed deposits require principal amount');
        return false;
      }
      const principal = parseFloat(formData.openingBalance);
      if (isNaN(principal) || principal <= 0) {
        setError('FD principal must be a positive number');
        return false;
      }
      if (formData.interest_rate) {
        const interestRate = parseFloat(formData.interest_rate);
        if (isNaN(interestRate) || interestRate < 0) {
          setError('Interest rate must be a non-negative number');
          return false;
        }
      }
    }

    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setLoading(true);
    setError('');

    const accountType = accountTypeForKind(lockedKind ?? formData.kind);
    const submitKind = lockedKind ?? formData.kind;

    try {
      const accountData = {
        instrument: {
          bank: formData.bank.trim(),
          instrumentType: submitKind,
          productName: formData.productName.trim(),
          network: submitKind === InstrumentType.CREDIT_CARD ? formData.network || undefined : undefined,
          instrumentDisplayName: formData.displayName.trim(),
          notes: formData.notes || undefined,
        },
        account: {
          ownerName: formData.ownerName.trim()||null,
          account_type: accountType,
          ...(submitKind === InstrumentType.BANK_ACCOUNT || submitKind === InstrumentType.WALLET
            ? { min_balance: parseFloat(formData.openingBalance) }
            : {}),
          ...(submitKind === InstrumentType.CREDIT_CARD
            ? {
                credit_limit: parseFloat(formData.credit_limit),
                interest_rate: parseFloat(formData.interest_rate),
                statement_day: parseInt(formData.statement_day, 10),
              }
            : {}),
          ...(submitKind === InstrumentType.LOAN
            ? {
                principal: parseFloat(formData.principal),
                interest_rate: formData.interest_rate ? parseFloat(formData.interest_rate) : undefined,
              }
            : {}),
          ...(submitKind === InstrumentType.DEMAT ? { min_balance: 0 } : {}),
          ...(submitKind === InstrumentType.GOLD
            ? {
                min_balance: formData.openingBalance ? parseFloat(formData.openingBalance) : 0,
                grams: parseFloat(formData.grams),
                investment_type: InvestmentType.GOLD,
              }
            : {}),
          ...(submitKind === InstrumentType.FD
            ? {
                min_balance: parseFloat(formData.openingBalance),
                interest_rate: formData.interest_rate
                  ? parseFloat(formData.interest_rate)
                  : undefined,
                maturity_date: formData.maturity_date || undefined,
                investment_type: InvestmentType.FD,
              }
            : {}),
        },
      };

      if (isEdit && account) {
        await apiClient.updateAccount(account.account_id, accountData);
      } else {
        await apiClient.createAccount(accountData);
      }

      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Failed to save account');
    } finally {
      setLoading(false);
    }
  };

  const kind = lockedKind ?? formData.kind;
  const providers=providerSuggestions(kind,savedSuggestions),products=productSuggestions(kind,formData.bank,savedSuggestions);
  const providerMatches=matchingProviders(providers,formData.bank).slice(0,5),productMatches=matchingProducts(products,formData.productName).slice(0,5);
  const duplicateAccounts=matchingAccounts(kind,formData.bank,formData.productName,savedSuggestions,account?.account_id);
  const displaySuggestion=suggestedAccountName(formData.bank,formData.productName);


  const title = (() => {
    if (lockedKind === InstrumentType.WALLET) {
      return isEdit ? 'Edit Wallet' : 'Add Wallet';
    }
    return isEdit ? 'Edit Account' : 'Create Account';
  })();

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-semibold mb-2 text-gray-900">{title}</h3><p className="mb-4 text-sm text-gray-500">Choose bank/provider and product suggestions, or enter your own details.</p>{suggestionError&&<p role="status" className="mb-3 text-xs text-gray-500">{suggestionError}</p>}

        {error && (
          <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {!lockedKind && (
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">Account kind *</label>
                <select
                  value={kind}
                  onChange={(e) => setField('kind', e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                  required
                >
                  <option value={InstrumentType.BANK_ACCOUNT}>Bank Account</option>
                  <option value={InstrumentType.CREDIT_CARD}>Credit Card</option>
                  <option value={InstrumentType.LOAN}>Loan</option>
                  <option value={InstrumentType.DEMAT}>Demat Account</option>
                  <option value={InstrumentType.GOLD}>Physical Gold</option>
                  <option value={InstrumentType.FD}>Fixed Deposit</option>
                  <option value={InstrumentType.WALLET}>Wallet</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {providerLabel(kind)} *
              </label>
              <input
                type="text"
                aria-label={providerLabel(kind)}
                list={suggestionId+'-providers'}
                autoComplete="off"
                value={formData.bank}
                onChange={(e) => setField('bank', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                placeholder={
                  kind === InstrumentType.WALLET
                    ? 'e.g. Paytm'
                    : kind === InstrumentType.DEMAT
                    ? 'e.g. Upstox'
                    : kind === InstrumentType.GOLD
                    ? 'e.g. Tanishq / Self'
                    : 'e.g. HDFC Bank'
                }
                required
              />
              <datalist id={suggestionId+'-providers'}>{providers.map(value=><option key={value} value={value}/>)}</datalist>
              {providerMatches.length>0&&<div className="mt-2 flex flex-wrap gap-1.5" aria-label="Provider suggestions">{providerMatches.map(value=><button type="button" key={value} disabled={loading} onClick={()=>setField('bank',value)} className="rounded-full border border-gray-200 px-2.5 py-1 text-xs text-blue-700 hover:bg-blue-50">{value}</button>)}</div>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Product / scheme *</label>
              <input
                type="text"
                aria-label="Product / scheme"
                list={suggestionId+'-products'}
                autoComplete="off"
                value={formData.productName}
                onChange={(e) => setField('productName', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                placeholder={productPlaceholder(kind)}
                required
              />
              <datalist id={suggestionId+'-products'}>{products.map(value=><option key={value} value={value}/>)}</datalist>
              {productMatches.length>0&&<div className="mt-2 flex flex-wrap gap-1.5" aria-label="Product suggestions">{productMatches.map(value=><button type="button" key={value} disabled={loading} onClick={()=>setField('productName',value)} className="rounded-full border border-gray-200 px-2.5 py-1 text-xs text-blue-700 hover:bg-blue-50">{value}</button>)}</div>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Display name *</label>
              <input
                type="text"
                aria-label="Display name"
                value={formData.displayName}
                onChange={(e) => setField('displayName', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                placeholder="Name shown in your list"
                required
              />
              {displaySuggestion&&displaySuggestion!==formData.displayName&&<button type="button" disabled={loading} onClick={()=>setField('displayName',displaySuggestion)} className="mt-2 break-words text-left text-xs text-blue-700 underline">Use suggested name: {displaySuggestion}</button>}
              {duplicateAccounts.length>0&&<p role="status" className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{duplicateAccounts.length} account(s) already use this provider and product in this workspace: {duplicateAccounts.map(item=>item.displayName).join(', ')}. Use a distinct display name if this is another account.</p>}
            </div>

            <div><label className="mb-1 block text-sm font-medium text-gray-700">Account holder / business name</label><input aria-label="Account holder name" maxLength={100} value={formData.ownerName} onChange={e=>setField('ownerName',e.target.value)} className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900" placeholder="As printed on statements (optional)"/><p className="mt-1 text-xs text-gray-500">Used to distinguish your own accounts from other people or businesses. Statement headers can fill this automatically.</p></div>
            {kind === InstrumentType.CREDIT_CARD && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Network</label>
                <select
                  value={formData.network}
                  onChange={(e) => setField('network', e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                >
                  <option value="">Select Network</option>
                  <option value="VISA">VISA</option>
                  <option value="MASTERCARD">Mastercard</option>
                  <option value="RUPAY">RuPay</option>
                  <option value="AMEX">American Express</option>
                </select>
              </div>
            )}

            {(kind === InstrumentType.BANK_ACCOUNT || kind === InstrumentType.WALLET) && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Opening balance *</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.openingBalance}
                  onChange={(e) => setField('openingBalance', e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                  placeholder="0.00"
                  required
                />
                <p className="text-xs text-gray-500 mt-1">Balance before your recorded transactions. Can be negative for an overdraft.</p>
              </div>
            )}

            {kind === InstrumentType.CREDIT_CARD && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Credit limit *</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.credit_limit}
                    onChange={(e) => setField('credit_limit', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="0.00"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Interest rate (%) *</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.interest_rate}
                    onChange={(e) => setField('interest_rate', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="0.00"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Statement day *</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={formData.statement_day}
                    onChange={(e) => setField('statement_day', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="1-31"
                    required
                  />
                </div>
              </>
            )}

            {kind === InstrumentType.LOAN && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Opening loan principal *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={formData.principal}
                    onChange={(e) => setField('principal', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="0.00"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Interest rate (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.interest_rate}
                    onChange={(e) => setField('interest_rate', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="0.00"
                  />
                </div>
              </>
            )}

            {kind === InstrumentType.DEMAT && (
              <div className="md:col-span-2 text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-md p-3">
                After creating, import a holdings PDF from{' '}
                <span className="font-medium text-gray-900">Holdings Parser</span> to add stocks/ETFs/MFs.
              </div>
            )}

            {kind === InstrumentType.GOLD && (
              <>
                {goldRate != null && <p className="text-sm text-amber-800">Current rate: ₹{goldRate.toLocaleString()} / g. Value is calculated automatically from the weight you enter.</p>}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Weight (grams) *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={formData.grams}
                    onChange={(e) => setField('grams', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="e.g. 10.5"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{goldRate == null ? 'Current value *' : 'Manual value (optional fallback)'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.openingBalance}
                    onChange={(e) => setField('openingBalance', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="0.00"
                    required={goldRate == null}
                  />
                </div>
              </>
            )}

            {kind === InstrumentType.FD && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Principal *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={formData.openingBalance}
                    onChange={(e) => setField('openingBalance', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="0.00"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Interest rate (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.interest_rate}
                    onChange={(e) => setField('interest_rate', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                    placeholder="e.g. 7.1"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Maturity date</label>
                  <input
                    type="date"
                    value={formData.maturity_date}
                    onChange={(e) => setField('maturity_date', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                  />
                </div>
              </>
            )}

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
              <textarea
                value={formData.notes}
                onChange={(e) => setField('notes', e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 bg-white"
                rows={2}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-md bg-white text-gray-900 hover:bg-gray-50 transition-colors"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
              disabled={loading}
            >
              {loading ? (isEdit ? 'Updating...' : 'Creating...') : isEdit ? 'Update Account' : 'Create Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
