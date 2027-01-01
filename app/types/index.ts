export enum InstrumentType {
  CREDIT_CARD = 'CREDIT_CARD',
  BANK_ACCOUNT = 'BANK_ACCOUNT',
  WALLET = 'WALLET',
  LOAN = 'LOAN',
  DEMAT = 'DEMAT',
  GOLD = 'GOLD',
  FD = 'FD',
}

export enum AccountType {
  BANK = 'BANK',
  CREDIT = 'CREDIT',
  INVESTMENT = 'INVESTMENT',
  SAVINGS = 'SAVINGS',
  LOAN = 'LOAN',
  DEMAT = 'DEMAT',
  WALLET = 'WALLET',
  GOLD = 'GOLD',
  FD = 'FD',
}

export enum InvestmentType {
  GOLD = 'GOLD',
  FD = 'FD'
}

export enum TxnDirection {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT'
}

export interface Instrument {
  id: number;
  bank: string;
  instrumentType: InstrumentType;
  productName: string;
  network?: string;
  notes?: string;
  instrumentDisplayName: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialAccount {
  ownerName?: string | null;
  account_id: number;
  bank: string;
  account_type: AccountType;
  product_name: string;
  min_balance?: number;
  current_balance?: number;
  opening_balance?: number;
  last_transaction_at?: string | null;
  available_balance?: number;
  emi_blocked?: number;
  credit_limit?: number;
  interest_rate?: number;
  statement_day?: number;
  is_active: boolean;
  created_at: string;
  investment_type?: InvestmentType;
  units?: number;
  grams?: number;
  maturity_date?: string;
  instrument?: {
    id: number | null;
    instrumentType: InstrumentType;
    instrumentDisplayName: string;
    network?: string | null;
  };
}

export interface Transaction {
  cardBreakdown?: {statementId:string;name:string;covered:number;unitemised:number;netPurchases:number;scaled:boolean;unreviewedCredits:number};
  spendingParts?: {amount:number;category:string;merchant:string;unmarked:boolean}[];
  channel?: string;
  channelSource?: string;
  channelRuleId?: number | null;
  channelRulePhrase?: string | null;
  channelReason?: string;
  paymentChannelOverride?: string | null;
  paymentInstrumentId?: number | null;
  paymentInstrument?: {id:number;name:string;kind:string;lastFour?:string|null} | null;
  source_statement_id?: string | null;
  category?: string;
  spendingCategory?: string | null;
  tagId?: number | null;
  tagName?: string | null;
  tagColor?: string;
  tagSource?: string;
  tagRuleId?: number | null;
  tagRulePhrase?: string | null;
  hasTagOverride?: boolean;
  isUnmarkedSpending?: boolean;
  automatic?: boolean;
  source?: string;
  status?: string;
  currency?: string;
  txn_id: number;
  movement_reference?: string;
  account_id: number;
  txn_ts: string;
  amount: number;
  direction: TxnDirection;
  merchant: string;
  notes?: string;
  userNote?: string | null;
  created_at: string;
  account?: {
    account_id: number;
    bank: string;
    product_name: string;
    account_type: AccountType;
  };
}

export interface CreateAccountRequest {
  instrument: {
    bank: string;
    instrumentType: InstrumentType;
    productName: string;
    network?: string;
    instrumentDisplayName: string;
    notes?: string;
  };
  account: {
    account_type: AccountType;
    min_balance?: number;
    principal?: number;
    credit_limit?: number;
    interest_rate?: number;
    statement_day?: number;
    investment_type?: InvestmentType;
    units?: number;
    grams?: number;
    maturity_date?: string;
  };
}

export interface CreateTransactionRequest {
  account_id: number;
  txn_ts: string;
  amount: number;
  direction: TxnDirection;
  merchant: string;
  notes?: string;
}

export interface RepaymentRequest {
  from_account_id: number;
  to_account_id: number;
  amount: number;
  txn_ts?: string;
  notes?: string;
}

export interface TransferRequest {
  from_account_id: number;
  to_account_id: number;
  amount: number;
  txn_ts?: string;
  notes?: string;
  transfer_type: 'SELF_TRANSFER' | 'REPAYMENT';
}

export interface CalculatedBalance {
  account_id: number;
  balance: number;
  as_of_ts: string;
  created_at: string;
  account: {
    account_id: number;
    bank: string;
    product_name: string;
    account_type: AccountType;
    credit_limit?: number;
    available_balance?: number;
    min_balance?: number;
    emi_blocked?: number;
    investment_type?: string;
    grams?: number;
    maturity_date?: string;
  };
}

export interface Emi {
  id: number;
  userId: number;
  accountId: number;
  name: string;
  principal: number;
  emiAmount: number;
  totalMonths: number;
  startDate: string;
  paymentsMade: number;
  isActive: boolean;
  remainingPrincipal: number;
  monthsRemaining: number;
  paymentsRemaining: number;
  nextDueDate: string;
  createdAt: string;
  updatedAt: string;
  account?: {
    account_id: number;
    bank: string;
    product_name: string;
    account_type: AccountType | string;
    credit_limit?: number;
    nickname?: string | null;
  };
}

export interface CreateEmiRequest {
  name: string;
  accountId: number;
  principal: number;
  emiAmount: number;
  totalMonths: number;
  startDate: string;
  paymentsMade?: number;
}

export interface Goal {
  id: number;
  userId: number;
  accountId: number;
  name: string;
  targetAmount: number;
  savedTillNow: number;
  tenureMonths: number;
  monthlyExpected: number;
  startDate: string;
  isActive: boolean;
  monthsRemaining: number;
  requiredMonthly: number;
  savingsExpectedNextMonth: number;
  progressPct: number;
  endDate: string;
  needsRecalc: boolean;
  createdAt: string;
  updatedAt: string;
  account?: {
    account_id: number;
    bank: string;
    product_name: string;
    nickname?: string | null;
  };
}

export interface CreateGoalRequest {
  name: string;
  accountId: number;
  targetAmount: number;
  tenureMonths: number;
  monthlyExpected?: number;
  savedTillNow?: number;
  startDate?: string;
}

export interface Holding {
  id: number;
  accountId: number;
  isin: string;
  scripName: string;
  quantity: number;
  freeQty: number | null;
  rate: number | null;
  valuation: number | null;
  asOfDate: string | null;
  createdAt: string;
  updatedAt: string;
  account?: {
    account_id: number;
    nickname?: string | null;
    bank: string;
    product_name: string;
  };
}

export interface ImportHoldingsRequest {
  accountId: number;
  mode?: 'merge' | 'replace';
  holdings: Array<{
    isin: string;
    scrip_name: string;
    quantity: string | number;
    free_qty?: string | number;
    rate?: string | number;
    valuation?: string | number;
    as_of_date?: string;
  }>;
}

export type SplitwiseDirection = 'I_OWE' | 'THEY_OWE';

export interface SplitwiseEntry {
  id: number;
  userId: number;
  personName: string;
  direction: SplitwiseDirection;
  amount: number;
  notes: string | null;
  entryDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSplitwiseRequest {
  personName: string;
  direction: SplitwiseDirection;
  amount: number;
  notes?: string;
  entryDate?: string;
}

export interface ApiResponse<T> {
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}
