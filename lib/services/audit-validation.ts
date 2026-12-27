import { InputError } from './ledger-movements';
import { AUDIT_EVENTS } from './audit-report';
export function auditText(x: any, name: string, required = false, max = 4000): string {
  if (x == null && !required) return '';
  if (typeof x !== 'string' || x.trim().length > max || (required && !x.trim())) throw new InputError(`Enter a valid ${name}.`);
  return x.trim();
}
export function auditMoney(x: any, nullable = false, signed = false): string | null {
  if (nullable && (x == null || x === '')) return null;
  const value = x == null || x === '' ? '0' : String(x);
  if (!(signed ? /^-?\d{1,12}(\.\d{1,2})?$/ : /^\d{1,12}(\.\d{1,2})?$/).test(value)) throw new InputError('Amounts must be valid INR values with at most two decimal places.');
  return value;
}
export function auditDate(x: any, nullable = false): Date | null {
  if (nullable && (x == null || x === '')) return null;
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x) || Number(x.slice(0, 4)) < 1900) throw new InputError('Use a valid date in YYYY-MM-DD format.');
  const d = new Date(x + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== x) throw new InputError('Use a valid calendar date.');
  return d;
}
export function salaryValues(body: any, monthly = false) {
  const fields = monthly ? ['monthlyGross', 'monthlyTax', 'monthlyEmployeePF', 'monthlyEmployerPF', 'monthlyOtherDeductions'] : ['gross', 'tax', 'employeePF', 'employerPF', 'otherDeductions'];
  const data: Record<string, string> = {};
  for (const key of fields) data[key] = auditMoney(body[key])!;
  if (Number(data[fields[1]]) + Number(data[fields[2]]) + Number(data[fields[4]]) > Number(data[fields[0]]) + 0.001) throw new InputError('Tax, employee PF and other deductions cannot exceed gross pay.');
  return data;
}
export function eventData(body: any) {
  if (!AUDIT_EVENTS.includes(body.kind)) throw new InputError('Select a valid adjustment type.');
  const amount = auditMoney(body.amount, false, body.kind === 'VALUATION_GAIN')!;
  if (body.kind !== 'VALUATION_GAIN' && Number(amount) <= 0) throw new InputError('Enter a positive adjustment amount.');
  return { kind: body.kind, date: auditDate(body.date)!, amount, label: auditText(body.label, 'description', true, 200), notes: auditText(body.notes, 'notes') };
}
