import {describe,it,expect} from 'vitest';
import {extractPdfLines} from '../lib/parsers/pdf-text';
import {parseStatementLines} from '../lib/parsers/statement';
import {trailingPeriodStart} from '../lib/services/insights-period';
import {textPdf} from './fixtures/pdf';
type Text={text:string;x:number;y:number};
const text=(s:string,x:number,y:number):Text=>({text:s,x,y});
const dcbHeader=[text('Date*',17,750),text('Transaction Details',60.46,750),text('Cheque',277.77,750),text('Withdrawals',321.23,750),text('Deposits',408.15,750),text('Balance',495.08,750)];
const dcbRows=[text('Opening Balance',60,730),text('1000.00',550,730),text('01-04-2026',17,710),text('UPI:PAY:123456789012/Test merchant',60.46,710),text('100.00',382.74,710),text('900.00',550,710),text('02-04-2026',17,690),text('UPI:REC:123456789013/Test transfer',60.46,690),text('500.00',465,690),text('1400.00',550,690)];
const idfcHeader=[text('Opening Balance',66.33,780),text('Total Debit',216.63,780),text('Total Credit',353.07,780),text('Closing Balance',481.88,780),text('1000.00',147,765),text('100.00',258,765),text('1000.00',396,765),text('1900.00',561,765),text('Transaction',47,705),text('Cheque',304.5,705),text('Value Date',128.05,700),text('Particulars',219.61,700),text('Debit',374.86,700),text('Credit',452.16,700),text('Balance',527.23,700),text('Date',60,694),text('No',314,694),text('Opening Balance',207,680),text('1000.00',550,680)];
const idfcRows=[text('UPI/DR/123456789012/S',192.71,662),text('08-Nov-2025',35,650),text('08-Nov-2025',113.86,650),text('POTIFY/HDFC/merchant/',192.71,650),text('100.00',398,650),text('900.00',550,650),text('Amount',192.71,638),text('UPI/CR/123456789013/N',192.71,612),text('09-Nov-2025',35,600),text('09-Nov-2025',113.86,600),text('AME/BANK/handle/UPI',192.71,600),text('1000.00',467,600),text('1900.00',550,600)];
async function parse(pages:Text[][]){return parseStatementLines(await extractPdfLines(textPdf(pages)));}
describe('positioned bank statement tables',()=>{
 it('uses DCB cell boundaries for right-aligned withdrawals and deposits',async()=>{
  const rows=await parse([[...dcbHeader,...dcbRows]]);expect(rows.map(row=>[row.debit,row.credit])).toEqual([['100.00',''],['','500.00']]);
 });
 it('does not turn dates in a supplementary tax table into bank transactions',async()=>{
  expect(await parse([[...dcbHeader,...dcbRows,text('31-12-2026',95,300),text('45.00',362,300)]])).toHaveLength(2);
 });
 it('blocks running balance mismatches instead of silently changing direction',async()=>{
  await expect(parse([[...dcbHeader,...dcbRows.map(t=>t.text==='900.00'?{...t,text:'999.00'}:t)]])).rejects.toThrow('running balance');
 });
 it('keeps IDFC narration above/below a dated row together and verifies printed totals',async()=>{
  const rows=await parse([[...idfcHeader,...idfcRows]]);
  expect(rows).toHaveLength(2);expect(rows[0]).toMatchObject({date:'2025-11-08',description:'UPI/DR/123456789012/SPOTIFY/HDFC/merchant/Amount',debit:'100.00',credit:''});
  expect(rows[1].description).toBe('UPI/CR/123456789013/NAME/BANK/handle/UPI');
 });
 it('blocks IDFC summary mismatches',async()=>{
  await expect(parse([[...idfcHeader.map(t=>t.y===765&&t.text==='1900.00'?{...t,text:'1800.00'}:t),...idfcRows]])).rejects.toThrow('totals do not reconcile');
 });
});
describe('trailing Insights ranges',()=>{
 it('uses actual trailing months rather than dropping the first month of a year',()=>{
  expect(trailingPeriodStart('2027-01-01',12)).toBe('2026-01-01');
  expect(trailingPeriodStart('2026-08-20',3)).toBe('2026-05-20');
  expect(trailingPeriodStart('2026-08-20',6)).toBe('2026-02-20');
 });
 it('clamps calendar month ends and rejects impossible dates',()=>{
  expect(trailingPeriodStart('2024-02-29',12)).toBe('2023-02-28');
  expect(trailingPeriodStart('2026-05-31',3)).toBe('2026-02-28');
  expect(()=>trailingPeriodStart('2026-02-31',12)).toThrow();
 });
});
