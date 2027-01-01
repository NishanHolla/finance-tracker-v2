import { InputError } from '../services/input-error';
import { type PdfLine, type PdfSpan } from './pdf-text';
import { normalizeStatementDate, type StatementRow } from './statement';

const date = /^\d{2}[-/]\d{2}[-/]\d{2,4}$/;
const money = /^([\d,]+\.\d{2})(?:\((Cr|Dr)\))?$/i;
const amount = (span: PdfSpan) => span.text.trim().match(money);
const value = (span: PdfSpan) => amount(span)![1].replace(/,/g, '');
const cents = (value: string) => Math.round(Number(value) * 100);

/** Keep narration, reference and amount cells separate on wrapped bank tables. */
export function parseBankTableLayout(lines: PdfLine[]): StatementRow[] | null {
  const hdfc = lines.find(line => /Date Narration Chq\.\/Ref\.No\. Value Dt Withdrawal Amt\. Deposit Amt\.\s*Closing Balance/.test(line.text));
  const union = lines.find(line => /Date Remarks Balance\(/.test(line.text)) && lines.some(line => /Transaction Debit Credit/.test(line.text));
  if (!hdfc && !union) return null;
  const issuer = hdfc ? 'HDFC' : 'Union';
  const rows: StatementRow[] = [];
  let previous: number | null = null, debits = 0, credits = 0;
  for (const page of [...new Set(lines.map(line => line.page))]) {
    const pageLines = lines.filter(line => line.page === page);
    const spans = pageLines.flatMap(line => line.spans.map(span => ({ ...span, y: span.y ?? line.y ?? 0 })));
    const rules = pageLines.flatMap(line => line.tableRules ?? []);
    const header = pageLines.find(line => hdfc ? /Date Narration Chq\.\/Ref\.No\./.test(line.text) : /Date Remarks Balance\(/.test(line.text));
    const dates = spans.filter(span => span.x > 25 && span.x < 40 && date.test(span.text.trim())).sort((a, b) => b.y - a.y);
    const horizontal = new Map<number, { left: number; right: number }>();
    for (const rule of rules) if (Math.abs(rule.y1 - rule.y2) < .1) {
      const y = Math.round(rule.y1 * 100) / 100, old = horizontal.get(y) ?? { left: Infinity, right: -Infinity };
      horizontal.set(y, { left: Math.min(old.left, rule.x1, rule.x2), right: Math.max(old.right, rule.x1, rule.x2) });
    }
    const dividers = [...horizontal].filter(([, extent]) => extent.left < 40 && extent.right > 550).map(([y]) => y);
    const bodyEdges = rules.filter(rule => Math.abs(rule.x1 - rule.x2) < .1 && rule.x1 > 25 && rule.x1 < 30 && Math.max(rule.y1, rule.y2) < 700 && Math.min(rule.y1, rule.y2) > 55).sort((a, b) => Math.abs(b.y2 - b.y1) - Math.abs(a.y2 - a.y1));
    const top = hdfc && bodyEdges.length ? Math.max(bodyEdges[0].y1, bodyEdges[0].y2) : header ? (header.y ?? 0) - (hdfc ? 5 : 12) : 752;
    const bottom = hdfc && bodyEdges.length ? Math.min(bodyEdges[0].y1, bodyEdges[0].y2) : 120;
    const left = hdfc ? 67 : 150, right = hdfc ? 255 : 351;
    const description = (upper: number, lower: number) => spans.filter(span => span.x >= left && span.x < right && span.y < upper && span.y > lower).sort((a, b) => b.y - a.y || a.x - b.x).map(span => span.text.trim()).join('');
    if (hdfc && rows.length) {
      const end = dates.length ? dates[0].y + 4 : pageLines.find(line => /STATEMENT SUMMARY/.test(line.text))?.y ?? bottom;
      const previousRow = rows[rows.length - 1], [narration, reference] = previousRow.description.split(' · Ref: ');
      previousRow.description = narration + description(top, end) + (reference ? ' · Ref: ' + reference : '');
    }
    for (let index = 0; index < dates.length; index++) {
      const anchor = dates[index];
      if (anchor.y >= top || anchor.y <= bottom) throw new InputError(`${issuer} transaction is outside its table.`);
      const cells = spans.filter(span => Math.abs(span.y - anchor.y) < 2 && span.x >= (hdfc ? 396 : 351) && amount(span));
      const creditLeft = hdfc ? 474 : 427, balanceLeft = hdfc ? 552 : 500;
      const debit = cells.filter(span => span.x < creditLeft), credit = cells.filter(span => span.x >= creditLeft && span.x < balanceLeft), balance = cells.filter(span => span.x >= balanceLeft);
      if (debit.length + credit.length !== 1 || balance.length !== 1) throw new InputError(`${issuer} page ${page}, row ${index + 1}: amount columns are incomplete.`);
      if (!hdfc && (debit.some(span => amount(span)![2]?.toUpperCase() !== 'DR') || credit.some(span => amount(span)![2]?.toUpperCase() !== 'CR'))) throw new InputError('Union amount direction disagrees with its column.');
      const debitValue = debit.length ? value(debit[0]) : '', creditValue = credit.length ? value(credit[0]) : '';
      const balanceValue = (amount(balance[0])![2]?.toUpperCase() === 'DR' ? '-' : '') + value(balance[0]);
      const movement = cents(creditValue) - cents(debitValue);
      if (previous !== null && previous + movement !== cents(balanceValue)) throw new InputError(`${issuer} page ${page}, row ${index + 1}: running balance does not reconcile.`);
      previous = cents(balanceValue); debits += cents(debitValue); credits += cents(creditValue);
      const upper = hdfc ? anchor.y + 4 : Math.min(...dividers.filter(y => y > anchor.y + .5), index ? (dates[index - 1].y + anchor.y) / 2 : top);
      const lower = hdfc ? (index + 1 < dates.length ? dates[index + 1].y + 4 : bottom) : Math.max(...dividers.filter(y => y < anchor.y - .5), index + 1 < dates.length ? (anchor.y + dates[index + 1].y) / 2 : anchor.y - 12);
      const narration = description(upper, lower);
      const reference = spans.filter(span => span.x >= (hdfc ? 255 : 80) && span.x < (hdfc ? 357 : 150) && span.y < upper && span.y > lower).sort((a, b) => b.y - a.y || a.x - b.x).map(span => span.text.trim()).join('');
      if (!narration) throw new InputError(`${issuer} page ${page}, row ${index + 1}: narration is unreadable.`);
      const valueDate=hdfc?spans.find(span=>span.x>=357&&span.x<396&&Math.abs(span.y-anchor.y)<2&&date.test(span.text.trim())):null;
      rows.push({ date: normalizeStatementDate(anchor.text), description: narration + (reference ? ' · Ref: ' + reference : ''), debit: debitValue, credit:creditValue,balance:balanceValue,sourceEvidence:{bank:issuer,page,...(valueDate?{valueDate:normalizeStatementDate(valueDate.text)}:{})} });
    }
  }
  if (!rows.length) throw new InputError(`No readable ${issuer} transactions found.`);
  if (hdfc) {
    const summaryIndex = lines.findIndex(line => /Opening Balance Dr Count Cr Count Debits Credits Closing Bal/.test(line.text));
    const cells = lines[summaryIndex + 1]?.spans;
    if (summaryIndex < 0 || !cells || cells.length !== 6 || [0,3,4,5].some(index => !amount(cells[index]))) throw new InputError('Missing HDFC statement summary.');
    if (cents(value(cells[3])) !== debits || cents(value(cells[4])) !== credits || cents(value(cells[5])) !== previous || cents(value(cells[0])) + credits - debits !== previous || rows.filter(row => row.debit).length !== Number(cells[1].text) || rows.filter(row => row.credit).length !== Number(cells[2].text)) throw new InputError('HDFC statement totals do not reconcile.');
  }
  return rows;
}
