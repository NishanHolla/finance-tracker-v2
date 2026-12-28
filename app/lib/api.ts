import { workspaceFetch } from '@/lib/workspaces/client';
import { 
  FinancialAccount, 
  Transaction, 
  CreateAccountRequest, 
  CreateTransactionRequest,
  RepaymentRequest,
  TransferRequest,
  Emi,
  CreateEmiRequest,
  Goal,
  CreateGoalRequest,
} from '../types';

const API_BASE = '/api/v1';

class ApiClient {
  private async request<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const url = `${API_BASE}${endpoint}`;
    const response = await workspaceFetch(url, {
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
      ...options,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Unknown error' }));
      throw new Error(error.error?.message || error.error || `HTTP error! status: ${response.status}`);
    }

    return response.json();
  }

  async health(): Promise<{ status: string; timestamp: string }> {
    return this.request('/health');
  }

  async createAccount(data: CreateAccountRequest): Promise<{ account: FinancialAccount }> {
    return this.request('/accounts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getAccounts(params?: {
    type?: 'BANK' | 'CREDIT' | 'LOAN' | 'DEMAT';
    active?: boolean;
  }): Promise<{ accounts: FinancialAccount[] }> {
    const searchParams = new URLSearchParams();
    if (params?.type) searchParams.append('type', params.type);
    if (params?.active !== undefined) searchParams.append('active', params.active.toString());
    
    const query = searchParams.toString();
    return this.request(`/accounts${query ? `?${query}` : ''}`);
  }

  async updateAccount(accountId: number, data: {
    instrument?: any;
    account?: any;
  }): Promise<{ account: FinancialAccount }> {
    return this.request(`/accounts?id=${accountId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteAccount(accountId: number): Promise<{ success: boolean; accountId: number }> {
    return this.request(`/accounts?id=${accountId}`, {
      method: 'DELETE',
    });
  }

  async createTransaction(data: CreateTransactionRequest): Promise<{ transaction: Transaction }> {
    return this.request('/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getTransactions(params?: {
    account_id?: number;
    from_date?: string;
    to_date?: string;
    direction?: 'DEBIT' | 'CREDIT';
    limit?: number;
    offset?: number;
  }): Promise<{ transactions: Transaction[]; pagination: any }> {
    const searchParams = new URLSearchParams();
    if (params?.account_id) searchParams.append('account_id', params.account_id.toString());
    if (params?.from_date) searchParams.append('from_date', params.from_date);
    if (params?.to_date) searchParams.append('to_date', params.to_date);
    if (params?.direction) searchParams.append('direction', params.direction);
    if (params?.limit) searchParams.append('limit', params.limit.toString());
    if (params?.offset) searchParams.append('offset', params.offset.toString());
    
    const query = searchParams.toString();
    return this.request(`/transactions${query ? `?${query}` : ''}`);
  }

  async updateTransaction(transactionId: number, data: {
    account_id?: number;
    txn_ts?: string;
    amount?: number;
    direction?: 'DEBIT' | 'CREDIT';
    merchant?: string;
    notes?: string;
  }): Promise<{ transaction: Transaction }> {
    return this.request(`/transactions?id=${transactionId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteTransaction(transactionId: number): Promise<{ success: boolean; transactionId: number }> {
    return this.request(`/transactions?id=${transactionId}`, {
      method: 'DELETE',
    });
  }

  async repayment(data: RepaymentRequest): Promise<{ 
    fromTransactionId: number; 
    toTransactionId: number; 
    message: string; 
  }> {
    return this.request('/repayment', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async selfTransfer(data: TransferRequest): Promise<{ 
    fromTransactionId: number; 
    toTransactionId: number; 
    message: string; 
  }> {
    return this.request('/transfer', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getEmis(params?: { accountId?: number; active?: boolean }): Promise<{ emis: Emi[] }> {
    const searchParams = new URLSearchParams();
    if (params?.accountId) searchParams.append('accountId', params.accountId.toString());
    if (params?.active !== undefined) searchParams.append('active', params.active.toString());
    const query = searchParams.toString();
    return this.request(`/emis${query ? `?${query}` : ''}`);
  }

  async createEmi(data: CreateEmiRequest): Promise<{ emi: Emi }> {
    return this.request('/emis', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async payEmi(emiId: number): Promise<{ emi: Emi }> {
    return this.request(`/emis?id=${emiId}&action=pay`, {
      method: 'PUT',
      body: JSON.stringify({}),
    });
  }

  async deleteEmi(emiId: number): Promise<{ success: boolean; id: number }> {
    return this.request(`/emis?id=${emiId}`, {
      method: 'DELETE',
    });
  }

  async getGoals(params?: { accountId?: number; active?: boolean }): Promise<{ goals: Goal[] }> {
    const searchParams = new URLSearchParams();
    if (params?.accountId) searchParams.append('accountId', params.accountId.toString());
    if (params?.active !== undefined) searchParams.append('active', params.active.toString());
    const query = searchParams.toString();
    return this.request(`/goals${query ? `?${query}` : ''}`);
  }

  async createGoal(data: CreateGoalRequest): Promise<{ goal: Goal }> {
    return this.request('/goals', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateGoal(goalId: number, data: Partial<CreateGoalRequest> & { isActive?: boolean }): Promise<{ goal: Goal }> {
    return this.request(`/goals?id=${goalId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async contributeToGoal(goalId: number, amount: number, monthlyExpected?: number): Promise<{ goal: Goal }> {
    return this.request(`/goals?id=${goalId}&action=contribute`, {
      method: 'PUT',
      body: JSON.stringify({ amount, monthlyExpected }),
    });
  }

  async deleteGoal(goalId: number): Promise<{ success: boolean; id: number }> {
    return this.request(`/goals?id=${goalId}`, {
      method: 'DELETE',
    });
  }

  async getHoldings(accountId?: number): Promise<{ holdings: import('../types').Holding[] }> {
    const query = accountId != null ? `?accountId=${accountId}` : '';
    return this.request(`/holdings${query}`);
  }

  async importHoldings(data: import('../types').ImportHoldingsRequest): Promise<{
    success: boolean;
    count: number;
    totalValuation: number;
  }> {
    return this.request('/holdings', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getSplitwise(direction?: import('../types').SplitwiseDirection): Promise<{
    entries: import('../types').SplitwiseEntry[];
    summary: { iOwe: number; theyOwe: number; net: number };
  }> {
    const query = direction ? `?direction=${direction}` : '';
    return this.request(`/splitwise${query}`);
  }

  async createSplitwiseEntry(
    data: import('../types').CreateSplitwiseRequest
  ): Promise<{ entry: import('../types').SplitwiseEntry }> {
    return this.request('/splitwise', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteSplitwiseEntry(id: number): Promise<{ success: boolean; id: number }> {
    return this.request(`/splitwise?id=${id}`, {
      method: 'DELETE',
    });
  }

  async getStatementTransactions(params?: {
    account_name?: string;
    exclude_existing?: boolean;
    target_account_id?: number;
  }): Promise<{
    transactions: Array<{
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
    }>;
    accounts: string[];
    total_count: number;
    duplicate_count: number;
  }> {
    const searchParams = new URLSearchParams();
    if (params?.account_name) searchParams.append('account_name', params.account_name);
    if (params?.target_account_id) searchParams.append('target_account_id', String(params.target_account_id));
    if (params?.exclude_existing !== undefined)
      searchParams.append('exclude_existing', params.exclude_existing.toString());

    const query = searchParams.toString();
    return this.request(`/statement-transactions${query ? `?${query}` : ''}`);
  }

  async importStatementTransactions(data: {
    transactions: Array<{
      statement_id: number;
      date: string;
      description: string;
      amount: number;
      direction: 'DEBIT' | 'CREDIT';
      calculated_id?: string;
      account_name?: string;
    }>;
    target_account_id: number;
  }): Promise<{ success: boolean; count: number; skipped: number }> {
    return this.request('/statement-transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }
}

export const apiClient = new ApiClient();
