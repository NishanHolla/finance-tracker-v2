import { Prisma } from '@prisma/client';

export class InputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function positiveMoney(value: unknown): Prisma.Decimal {
  if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d{1,10}(\.\d{1,2})?$/.test(String(value))) throw new InputError('Amount must be a positive number with at most two decimal places.');
  const amount = new Prisma.Decimal(value);
  if (!amount.isPositive() || amount.isZero()) throw new InputError('Amount must be greater than zero.');
  return amount;
}
export function accountId(value: unknown): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new InputError('A valid account ID is required.');
  return id;
}
export function validDate(value: unknown): Date {
  if (typeof value !== 'string' || !value.trim()) throw new InputError('A valid transaction date is required.');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new InputError('A valid transaction date is required.');
  return date;
}

export async function recordMovement(_db: any, _body: any, _kind: 'transfer' | 'repayment'): Promise<any> {
  throw new InputError('Manual movements are disabled. Import bank statements and match their existing entries.', 405);
}
