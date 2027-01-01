import {parseBankLayout} from './bank-layouts';
import {parseBankTableLayout} from './bank-table-layouts';
import { parseKotakStatement } from './kotak-statement';
import { InputError } from '../services/ledger-movements';
import { lineX, type PdfLine } from './pdf-text';

export type StatementRow = { date: string; description: string; debit: string; credit: string; balance: string; sourceEvidence?:{bank?:string;page?:number;valueDate?:string}; reviewNote?: string; reviewAmount?: string };
const DATE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[/\.\- ](?:[A-Za-z]{3,9}|\d{1,2})[/\.\- ]\d{2,4})(?:\s+|$)/;
const MONEY = /(?<![\w.])[-+]?\d[\d,]*\.\d{2}(?![\d.])/g;
const noise = /^(?:page\s+\d|statement\s+period|opening\s+balance|closing\s+balance|date\s+(?:description|particulars|narration)|total\b|continued\b|generated\b)/i;
const clean = (s: string) => s.replace(/,/g, '').replace(/^\+/, '').trim();

export function normalizeStatementDate(value: string): string {
  const text = value.trim();
  let year: number, month: number, date: number;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) [year, month, date] = text.split('-').map(Number);
  else {
    const parts = text.split(/[/\.\- ]+/);
    if (parts.length !== 3) throw new InputError('Use a valid statement date.');
    date = Number(parts[0]);
    month = /^\d+$/.test(parts[1]) ? Number(parts[1]) : ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(parts[1].slice(0,3).toLowerCase()) + 1;
    year = Number(parts[2]);
    if (parts[2].length === 2) year += year >= 70 ? 1900 : 2000;
  }
  const result = new Date(Date.UTC(year, month - 1, date));
  if (year < 1900 || result.getUTCFullYear() !== year || result.getUTCMonth() !== month - 1 || result.getUTCDate() !== date) throw new InputError(`Invalid statement date: ${text}`);
  return result.toISOString().slice(0, 10);
}

export function parseStatementLines(lines: PdfLine[]): StatementRow[] {
  const table = parseBankTableLayout(lines);
  if (table) return table;
  const positioned = parseBankLayout(lines);
  if (positioned) return positioned;
  const kotak = parseKotakStatement(lines);
  if (kotak) return kotak;
  const rows: StatementRow[] = [];
  let columns: { debit: number; credit: number; balance: number } | null = null;
  let lastDescriptionX = 0;
  for (const line of lines) {
    const text = line.text.trim();
    const debitHeader = /\b(debit|withdrawals?)\b/i.exec(line.text), creditHeader = /\b(credit|deposits?)\b/i.exec(line.text), balanceHeader = /\bbalance\b/i.exec(line.text);
    if (/\bdate\b/i.test(text) && debitHeader && creditHeader && balanceHeader) {
      columns = { debit: lineX(line, debitHeader.index + debitHeader[0].length / 2), credit: lineX(line, creditHeader.index + creditHeader[0].length / 2), balance: lineX(line, balanceHeader.index + balanceHeader[0].length / 2) };
      continue;
    }
    if (!text || noise.test(text)) continue;
    const dm = DATE.exec(text);
    if (!dm) {
      // Preserve narration continuation lines without swallowing page footers.
      const first = line.spans[0];
      if (rows.length && first && first.x >= lastDescriptionX - 4 && (!columns || first.x < Math.min(columns.debit, columns.credit) - 20) && !/\d[\d,]*\.\d{2}/.test(text)) rows[rows.length - 1].description += ' ' + text;
      continue;
    }
    const matches = [...line.text.matchAll(MONEY)].filter(m => (m.index ?? 0) >= line.text.indexOf(dm[0]) + dm[0].length);
    if (!matches.length) continue;
    const description = text.slice(dm[0].length, (matches[0].index ?? 0) - (line.text.length - line.text.trimStart().length)).trim().replace(/\s+/g, ' ');
    if (/^(opening|closing|brought forward|carried forward)\b/i.test(description)) continue;
    const row: StatementRow = { date: normalizeStatementDate(dm[1]), description, debit: '', credit: '', balance: clean(matches[matches.length-1][0]) };
    lastDescriptionX = lineX(line, line.text.indexOf(dm[0]) + dm[0].length);
    const transactionAmounts = matches.slice(0, -1);
    if (columns && transactionAmounts.length) {
      for (const m of transactionAmounts) {
        const center = lineX(line, m.index! + m[0].length / 2);
        // Amounts inside narration are not transaction columns.
        const min = Math.min(columns.debit, columns.credit);
        if (center < min - Math.abs(columns.credit - columns.debit) / 2) continue;
        const side = Math.abs(center - columns.debit) <= Math.abs(center - columns.credit) ? 'debit' : 'credit';
        row[side] = clean(m[0]).replace(/^-/, '');
      }
    } else if (transactionAmounts.length >= 2) {
      row.debit = clean(transactionAmounts[transactionAmounts.length-2][0]);
      row.credit = clean(transactionAmounts[transactionAmounts.length-1][0]);
    } else if (transactionAmounts.length === 1) {
      const amount = transactionAmounts[0], raw = amount[0];
      const marker = /^\s*(DR|CR)\b/i.exec(line.text.slice(amount.index! + raw.length));
      if (marker) row[marker[1].toUpperCase() === 'DR' ? 'debit' : 'credit'] = clean(raw).replace(/^-/, '');
      else if (raw.startsWith('-') || raw.startsWith('+')) row[raw.startsWith('-') ? 'debit' : 'credit'] = clean(raw).replace(/^-/, '');
      else row.reviewNote = `Direction unclear for ${clean(raw)}. Enter it as debit or credit before ingesting.`;
    }
    if (!row.debit && !row.credit) row.reviewNote ??= 'Transaction amount or direction is unclear. Fill the debit or credit column before ingesting.';
    rows.push(row);
  }
  return rows;
}
