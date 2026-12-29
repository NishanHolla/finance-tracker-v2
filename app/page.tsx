'use client';

import Link from 'next/link';
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { FinancialAccount, Transaction, CalculatedBalance, Holding, SplitwiseEntry } from './types';
import { apiClient } from './lib/api';
import InstrumentsTab from './components/InstrumentsTab';
import HoldingsTab from './components/HoldingsTab';
import WalletsTab from './components/WalletsTab';
import TransactionsDataTab from './components/TransactionsDataTab';
import SplitwiseTab from './components/SplitwiseTab';
import EmisTab from './components/EmisTab';
import GoalsTab from './components/GoalsTab';
import GoldRateSettings from './components/GoldRateSettings';
import AuditTab from './components/AuditTab';
import TaxTab from './components/TaxTab';
import InsightsTab from './components/InsightsTab';
import TagsTab from './components/TagsTab';
import StatementsTab from './components/StatementsTab';

type TabId =
  | 'tax'
  | 'statements'
  | 'tags'
  | 'insights'
  | 'instruments'
  | 'holdings'
  | 'wallets'
  | 'transactions'
  | 'balances'
  | 'splitwise'
  | 'emis'
  | 'goals'
  | 'audit';

const VALID_TABS: TabId[] = [
  'tax',
  'statements',
  'tags',
  'insights',
  'instruments',
  'holdings',
  'wallets',
  'transactions',
  'balances',
  'splitwise',
  'emis',
  'goals',
  'audit',
];

function DashboardInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tabParam = searchParams.get('tab');
  const initialTab: TabId =
    tabParam && VALID_TABS.includes(tabParam as TabId) ? (tabParam as TabId) : 'insights';

  const [activeTab, setActiveTab] = useState<TabId>(initialTab);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [balances, setBalances] = useState<CalculatedBalance[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [splitwiseEntries, setSplitwiseEntries] = useState<SplitwiseEntry[]>([]);
  const [splitwiseSummary, setSplitwiseSummary] = useState({ iOwe: 0, theyOwe: 0, net: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setActiveTab(tabParam && VALID_TABS.includes(tabParam as TabId) ? tabParam as TabId : 'insights');
  }, [tabParam]);

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const fetchBalancesFromTransactions = async () => {
    try {
      const accountsData = await apiClient.getAccounts();
      const activeAccounts = accountsData.accounts.filter(acc => acc.is_active);
      const calculatedBalances: CalculatedBalance[] = activeAccounts.map(account => ({
        account_id: account.account_id,
        balance: Number(account.current_balance ?? 0),
        as_of_ts: account.last_transaction_at ?? new Date().toISOString(),
        created_at: new Date().toISOString(),
        account: { ...account, available_balance: account.available_balance },
      }));

      setBalances(calculatedBalances);
    } catch (error) {
      console.error('Error calculating balances from transactions:', error);
      setBalances([]);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      switch (activeTab) {
        case 'instruments':
        case 'wallets': {
          const accountsData = await apiClient.getAccounts();
          setAccounts(accountsData.accounts);
          break;
        }
        case 'holdings': {
          const [holdingsRes, accountsData] = await Promise.all([
            apiClient.getHoldings(),
            apiClient.getAccounts(),
          ]);
          setHoldings(holdingsRes.holdings);
          setAccounts(accountsData.accounts);
          break;
        }
        case 'transactions': {
          const transactionsData = await apiClient.getTransactions({ limit: 500 });
          setTransactions(transactionsData.transactions);
          break;
        }
        case 'balances':
          await fetchBalancesFromTransactions();
          break;
        case 'splitwise': {
          const data = await apiClient.getSplitwise();
          setSplitwiseEntries(data.entries);
          setSplitwiseSummary(data.summary);
          break;
        }
        case 'emis':
        case 'goals':
        case 'audit':
        case 'insights':
        case 'tags':
        case 'statements':
          break;
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  };

  const walletCount = accounts.filter((a) => a.account_type === 'WALLET').length;
  const selfLoading = activeTab === 'tax' || activeTab === 'statements' || activeTab === 'tags' || activeTab === 'insights' || activeTab === 'emis' || activeTab === 'goals' || activeTab === 'audit';

  const navItems: { id: TabId; label: string; count?: number }[] = [
    {id:'tax',label:'Tax estimator'},
    {id:'insights',label:'Insights'}, {id:'instruments',label:'Accounts'},
    {id:'transactions',label:'Transactions'}, {id:'statements',label:'Statements'}, {id:'tags',label:'Tags & rules'}, {id:'balances',label:'Balances'},
    {id:'holdings',label:'Holdings'}, {id:'audit',label:'Audit tracker'},
    {id:'emis',label:'EMIs'}, {id:'goals',label:'Goals'}, {id:'splitwise',label:'Money owed'},
  ];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Finance Tracker</h1>
            <p className="mt-2 text-gray-600">
              Manage accounts, holdings, wallets, and transactions
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <GoldRateSettings onSaved={fetchData} />
            <Link
              href="/holdings-parser"
              className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Import holdings
            </Link>
            <Link
              href="/statement-parser"
              className="inline-flex items-center justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Upload bank statement
            </Link>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          <aside className="md:w-52 shrink-0">
            <nav className="bg-white shadow rounded-lg p-2 flex md:flex-col gap-1 overflow-x-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {setActiveTab(item.id);router.push('/?tab='+item.id,{scroll:false});}}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-md text-sm font-medium whitespace-nowrap text-left ${
                    activeTab === item.id
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count != null && item.count > 0 && (
                    <span className="bg-gray-100 text-gray-600 py-0.5 px-2 rounded-full text-xs">
                      {item.count}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </aside>

          <div className="flex-1 min-w-0 bg-white shadow rounded-lg">
            {loading && !selfLoading ? (
              <div className="p-6 text-center">
                <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                <p className="mt-2 text-gray-600">Loading...</p>
              </div>
            ) : (
              <>
                {activeTab === 'tax' && <TaxTab />}
                {activeTab === 'insights' && <InsightsTab />}
                {activeTab === 'tags' && <TagsTab />}
                {activeTab === 'statements' && <StatementsTab />}
                {activeTab === 'instruments' && (
                  <InstrumentsTab accounts={accounts} onRefresh={fetchData} />
                )}
                {activeTab === 'holdings' && <HoldingsTab holdings={holdings} />}
                {activeTab === 'wallets' && (
                  <WalletsTab accounts={accounts} onRefresh={fetchData} />
                )}
                {activeTab === 'transactions' && (
                  <TransactionsDataTab transactions={transactions} onRefresh={fetchData} />
                )}
                {activeTab === 'balances' && (
                  <BalancesTab balances={balances} onRefresh={fetchData} />
                )}
                {activeTab === 'splitwise' && (
                  <SplitwiseTab
                    entries={splitwiseEntries}
                    summary={splitwiseSummary}
                    onRefresh={fetchData}
                  />
                )}
                {activeTab === 'emis' && <EmisTab />}
                {activeTab === 'goals' && <GoalsTab />}
                {activeTab === 'audit' && <AuditTab />}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">
          Loading...
        </div>
      }
    >
      <DashboardInner />
    </Suspense>
  );
}


function BalancesTab({ balances, onRefresh }: { balances: CalculatedBalance[]; onRefresh: () => void }) {
  // Calculate total borrowing capacity and cash available
  const totalBorrowingCapacity = balances
    .filter(b => b.account?.account_type === 'CREDIT')
    .reduce((sum, b) => sum + Number(b.account?.credit_limit || 0), 0);
  
  const totalCashAvailable = balances
    .filter(b => b.account?.account_type === 'BANK' || b.account?.account_type === 'WALLET')
    .reduce((sum, b) => sum + Number(b.balance), 0);

  const totalDematValue = balances
    .filter(b => b.account?.account_type === 'DEMAT')
    .reduce((sum, b) => sum + Number(b.balance), 0);

  const totalLoanOutstanding = balances
    .filter(b => b.account?.account_type === 'LOAN')
    .reduce((sum, b) => sum + Number(b.balance), 0);

  // Total card liability includes separately tracked unbilled EMI principal.
  const netOutstandingBalance = balances
    .filter(b => b.account?.account_type === 'CREDIT')
    .reduce((sum, b) => sum + Number(b.balance) + Number(b.account?.emi_blocked ?? 0), 0);

  // Calculate total savings and investments
  const totalGold = balances
    .filter((b) => b.account?.account_type === 'GOLD' || b.account?.investment_type === 'GOLD')
    .reduce((sum, b) => sum + Number(b.balance), 0);

  const totalFD = balances
    .filter((b) => b.account?.account_type === 'FD' || b.account?.investment_type === 'FD')
    .reduce((sum, b) => sum + Number(b.balance), 0);

  const totalSavings = totalGold + totalFD;

  // Calculate net worth (cash + investments + demat − credit − loans)
  const netWorth = totalCashAvailable - netOutstandingBalance + totalSavings + totalDematValue - totalLoanOutstanding;

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Current Balances</h2>
          <p className="text-sm text-gray-600 mt-1">Opening balances plus imported bank statements; investments use latest valuations. Card and loan figures are last recorded estimates; bank statements do not establish current dues.</p>
        </div>
        <button
          onClick={onRefresh}
          className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 transition-colors"
        >
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg p-6 text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-blue-100 text-sm font-medium">Total Borrowing Capacity</p>
              <p className="text-3xl font-bold mt-2">₹{totalBorrowingCapacity.toLocaleString()}</p>
              <p className="text-blue-100 text-sm mt-2">
                Sum of all credit card limits
              </p>
            </div>
            <div className="bg-white/20 rounded-full p-3">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-r from-green-500 to-green-600 rounded-lg p-6 text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-green-100 text-sm font-medium">Total Cash Available</p>
              <p className="text-3xl font-bold mt-2">₹{totalCashAvailable.toLocaleString()}</p>
              <p className="text-green-100 text-sm mt-2">
                Balance of all bank accounts
              </p>
            </div>
            <div className="bg-white/20 rounded-full p-3">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-r from-purple-500 to-purple-600 rounded-lg p-6 text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-purple-100 text-sm font-medium">Total Savings</p>
              <p className="text-3xl font-bold mt-2">₹{totalSavings.toLocaleString()}</p>
              <p className="text-purple-100 text-sm mt-2">
                All investments and savings
              </p>
            </div>
            <div className="bg-white/20 rounded-full p-3">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-r from-sky-500 to-sky-600 rounded-lg p-6 text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sky-100 text-sm font-medium">Demat Holdings</p>
              <p className="text-3xl font-bold mt-2">₹{totalDematValue.toLocaleString()}</p>
              <p className="text-sky-100 text-sm mt-2">
                Market value across demat accounts
              </p>
            </div>
            <div className="bg-white/20 rounded-full p-3">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-r from-orange-500 to-orange-600 rounded-lg p-6 text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-white text-sm font-medium">Recorded card outstanding</p>
              <p className="text-3xl font-bold mt-2">₹{netOutstandingBalance.toLocaleString()}</p>
              <p className="text-white text-sm mt-2">
                Posted outstanding plus unbilled EMI principal
              </p>
            </div>
            <div className="bg-white/20 rounded-full p-3">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-r from-amber-600 to-amber-700 rounded-lg p-6 text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-amber-100 text-sm font-medium">Loan Outstanding</p>
              <p className="text-3xl font-bold mt-2">₹{totalLoanOutstanding.toLocaleString()}</p>
              <p className="text-amber-100 text-sm mt-2">
                Remaining principal across loans
              </p>
            </div>
            <div className="bg-white/20 rounded-full p-3">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
        </div>

        <div className={`rounded-lg p-6 text-white ${netWorth >= 0 ? 'bg-gradient-to-r from-indigo-500 to-indigo-600' : 'bg-gradient-to-r from-red-500 to-red-600'}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className={`${netWorth >= 0 ? 'text-indigo-100' : 'text-red-100'} text-sm font-medium`}>Estimated Net Worth</p>
              <p className="text-3xl font-bold mt-2">₹{Math.abs(netWorth).toLocaleString()}</p>
              <p className={`${netWorth >= 0 ? 'text-indigo-100' : 'text-red-100'} text-sm mt-2`}>
                {netWorth >= 0 ? 'Total assets minus liabilities' : 'Total liabilities exceed assets'}
              </p>
            </div>
            <div className="bg-white/20 rounded-full p-3">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M15 7h6m0 10v-3m-3 3h.01M15 17h.01M21 7h6m0 10v-3m-3 3h.01M21 17h.01" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Investment Breakdown */}
      {totalSavings > 0 && (
        <div className="mb-8">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Investment Breakdown</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-gradient-to-r from-yellow-500 to-yellow-600 rounded-lg p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-yellow-100 text-sm font-medium">Total Gold</p>
                  <p className="text-2xl font-bold mt-2">₹{totalGold.toLocaleString()}</p>
                  <p className="text-yellow-100 text-sm mt-2">
                    Value of all gold investments
                  </p>
                </div>
                <div className="bg-white/20 rounded-full p-3">
                  <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v13m0-13V6a2 2 0 112 0v2h0z" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-lg p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-blue-100 text-sm font-medium">Demat Holdings</p>
                  <p className="text-2xl font-bold mt-2">₹{totalDematValue.toLocaleString()}</p>
                  <p className="text-blue-100 text-sm mt-2">
                    Market value across demat accounts
                  </p>
                </div>
                <div className="bg-white/20 rounded-full p-3">
                  <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4m6 4l-8-8m4 4v8m0 0l8-8m-4 4h8m-4-4v8" />
                  </svg>
                </div>
              </div>
            </div>

            <div className="bg-gradient-to-r from-green-500 to-green-600 rounded-lg p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-green-100 text-sm font-medium">Total Fixed Deposits</p>
                  <p className="text-2xl font-bold mt-2">₹{totalFD.toLocaleString()}</p>
                  <p className="text-green-100 text-sm mt-2">
                    Value of all FD investments
                  </p>
                </div>
                <div className="bg-white/20 rounded-full p-3">
                  <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {balances.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-500">No active accounts found.</p>
          <p className="text-sm text-gray-400 mt-2">Add an account and its opening balance to get started.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {balances.map((balance) => (
            <div key={`${balance.account_id}-${balance.as_of_ts}`} className="border border-gray-200 rounded-lg p-4">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-semibold text-gray-900">
                    {balance.account?.bank} - {balance.account?.product_name}
                  </h3>
                  <p className="text-sm text-gray-600">
                    {balance.account?.account_type} Account
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    Last transaction: {new Date(balance.as_of_ts).toLocaleDateString()}
                    {balance.as_of_ts !== balance.created_at && (
                      <span className="ml-2 text-blue-600">
                        (Calculated {new Date(balance.created_at).toLocaleDateString()})
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-gray-600">
                    {balance.account?.account_type === 'CREDIT'
                      ? 'Posted outstanding'
                      : balance.account?.account_type === 'LOAN'
                      ? 'Outstanding Principal'
                      : balance.account?.account_type === 'DEMAT'
                      ? 'Holdings Value'
                      : balance.account?.account_type === 'GOLD'
                      ? 'Gold Value'
                      : balance.account?.account_type === 'FD'
                      ? 'FD Principal'
                      : 'Current Balance'}
                  </p>
                  <p
                    className={`text-2xl font-bold ${
                      balance.balance < 0 ? 'text-red-600' : 'text-gray-900'
                    }`}
                  >
                    ₹{balance.balance.toLocaleString()}
                  </p>
                  {balance.account?.account_type === 'GOLD' && balance.account?.grams != null && (
                    <p className="text-sm text-gray-600 mt-1">
                      {Number(balance.account.grams).toLocaleString()} g
                    </p>
                  )}
                  {balance.account?.account_type === 'FD' && balance.account?.maturity_date && (
                    <p className="text-sm text-gray-600 mt-1">
                      Matures {new Date(balance.account.maturity_date).toLocaleDateString()}
                    </p>
                  )}
                  {balance.account?.account_type === 'CREDIT' && (
                    <p className="text-sm text-gray-900 mt-1">
                      Recorded available estimate: ₹{(
                        (balance.account?.available_balance ?? 0)
                      ).toLocaleString()}
                    </p>
                  )}
                  {balance.account?.account_type === 'CREDIT' && (balance.account?.emi_blocked || 0) > 0 && (
                    <p className="text-xs text-orange-600 mt-1">
                      EMI blocked: ₹{(balance.account?.emi_blocked || 0).toLocaleString()}
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

