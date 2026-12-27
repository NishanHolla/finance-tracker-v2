import { InputError } from '../services/ledger-movements';
import type { PdfLine } from './pdf-text';
export type ParsedHolding = { isin: string; scrip_name: string; quantity: string; free_qty: string; rate: string; valuation: string; as_of_date: string };
const number = '(\\d[\\d,]*(?:\\.\\d+)?)';
const pattern = new RegExp('^(IN[A-Z0-9]{10})\\s+(.+?)\\s+' + Array.from({length:6},()=>number).join('\\s+') + '\\s+(\\d{2}-\\d{2}-\\d{4})\\s+' + number + '\\s+' + number + '\\s*$');
const labels = {ucc:/\bUCC\s*:\s*(.+)/i, holder_name:/^Name\s*:\s*(.+)/i,pan:/\bPAN\s*:\s*(.+)/i,boid:/\bBOID\s*:\s*(.+)/i,report_date_till:/Report Date Till\s*:\s*(.+)/i};
export function parseHoldingsLines(lines: PdfLine[]) {
  const text = lines.map(l=>l.text).join('\n'), upper = text.toUpperCase();
  const report = { broker: upper.includes('UPSTOX') ? 'Upstox' : upper.includes('ZERODHA') ? 'Zerodha' : upper.includes('GROWW') ? 'Groww' : upper.includes('ANGEL') ? 'Angel One' : 'Demat Broker', ucc:'',holder_name:'',pan:'',boid:'',report_date_till:'',holdings:[] as ParsedHolding[] };
  for (const [key,regex] of Object.entries(labels)) {
    const match = lines.map(l=>regex.exec(l.text.trim())).find(Boolean);
    if (match) (report as any)[key] = match[1].trim();
  }
  let pending = '';
  for (const l of lines) {
    const line = l.text.trim().replace(/\s+/g,' ');
    if (/^IN[A-Z0-9]{10}\b/.test(line)) pending = line;
    else if (pending) pending += ' ' + line;
    else continue;
    const m=pattern.exec(pending);
    if (m) {
      report.holdings.push({isin:m[1],scrip_name:m[2].trim(),quantity:m[3].replace(/,/g,''),free_qty:m[4].replace(/,/g,''),as_of_date:m[9],rate:m[10].replace(/,/g,''),valuation:m[11].replace(/,/g,'')});
      pending='';
    }
  }
  if (!report.holdings.length && !/\b(no holdings|no securities|zero holdings)\b/i.test(text)) throw new InputError('No supported holdings rows found. Review the statement format; nothing has been imported or removed.');
  return report;
}
