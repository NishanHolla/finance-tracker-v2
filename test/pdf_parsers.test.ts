import { describe, expect, it } from 'vitest';
import { extractPdfLines, lineFromText } from '../lib/parsers/pdf-text';
import { parseStatementLines, normalizeStatementDate } from '../lib/parsers/statement';
import { parseHoldingsLines } from '../lib/parsers/holdings';
import { textPdf } from './fixtures/pdf';
const lines=(rows:string[])=>rows.map(x=>lineFromText(x));

describe('TypeScript statement parsing', () => {
  it('normalizes Indian numeric, named-month and ISO dates without silently accepting impossible dates', () => {
    expect(normalizeStatementDate('31/01/26')).toBe('2026-01-31');expect(normalizeStatementDate('1 Jan 2026')).toBe('2026-01-01');expect(normalizeStatementDate('2026-02-01')).toBe('2026-02-01');
    expect(()=>normalizeStatementDate('31/02/2026')).toThrow();
  });
  it('handles signed amounts and explicit DR/CR markers', () => {
    const rows=parseStatementLines(lines(['01/01/2026 Shop -100.00 900.00','02/01/2026 Salary +1,000.00 1,900.00','03/01/2026 Fuel 50.00 DR 1,850.00','04/01/2026 Refund 25.00 CR 1,875.00']));
    expect(rows.map(r=>[r.debit,r.credit])).toEqual([['100.00',''],['','1000.00'],['50.00',''],['','25.00']]);
  });
  it('uses actual PDF header coordinates to distinguish blank debit/credit columns', async () => {
    const positions=[{text:'Date',x:40,y:750},{text:'Description',x:140,y:750},{text:'Debit',x:360,y:750},{text:'Credit',x:460,y:750},{text:'Balance',x:560,y:750},
      {text:'01/01/2026',x:40,y:730},{text:'Purchase',x:140,y:730},{text:'100.00',x:360,y:730},{text:'900.00',x:560,y:730},
      {text:'02/01/2026',x:40,y:710},{text:'Salary',x:140,y:710},{text:'1,000.00',x:460,y:710},{text:'1,900.00',x:560,y:710}];
    const extracted=await extractPdfLines(textPdf([positions]));
    const rows=parseStatementLines(extracted);expect(rows).toHaveLength(2);expect(rows[0].debit).toBe('100.00');expect(rows[1].credit).toBe('1000.00');
  });
  it('leaves ambiguous directions for review rather than guessing', () => {
    const [row]=parseStatementLines(lines(['01/01/2026 Unknown 100.00 900.00']));expect(row.debit).toBe('');expect(row.credit).toBe('');expect(row.reviewNote).toContain('Direction unclear');
  });
  it('handles all three amount columns and skips opening/closing balance rows', () => {
    const rows=parseStatementLines(lines(['Opening Balance 1,000.00','01/01/2026 Shop 100.00 0.00 900.00','Closing Balance 900.00']));expect(rows).toHaveLength(1);expect(rows[0].debit).toBe('100.00');
  });
  it('extracts text across multiple pages without a Python runtime', async () => {
    const pdf=textPdf([[{text:'01/01/2026 Shop -100.00 900.00',x:40,y:750}],[{text:'02/01/2026 Income +200.00 1100.00',x:40,y:750}]]);
    const rows=parseStatementLines(await extractPdfLines(pdf));expect(rows).toHaveLength(2);
  });
  it('rejects invalid, oversized and image-only PDFs with actionable messages', async () => {
    await expect(extractPdfLines(new Uint8Array(Buffer.from('not a pdf')))).rejects.toThrow('not a PDF');
    await expect(extractPdfLines(new Uint8Array(10*1024*1024+1))).rejects.toThrow('10 MB');
    await expect(extractPdfLines(textPdf([[]]))).rejects.toThrow('OCR');
  });
});

describe('TypeScript demat holdings parsing',()=>{
  const holding='INE263A01024 BHARAT ELECTRONIC-EQ 19.0 19.0 0.0 0.0 0.0 0.0 29-07-2026 387.65 7365.35';
  it('preserves report metadata and quantity/rate/valuation fields',()=>{
    const report=parseHoldingsLines(lines(['UPSTOX','UCC: TEST','Name: Test Holder','PAN: SAMPLE','BOID: TEST123','Report Date Till: 29-07-2026',holding]));
    expect(report.broker).toBe('Upstox');expect(report.ucc).toBe('TEST');expect(report.holdings[0]).toMatchObject({isin:'INE263A01024',quantity:'19.0',free_qty:'19.0',rate:'387.65',valuation:'7365.35',as_of_date:'29-07-2026'});
  });
  it('supports wrapped names and comma-formatted monetary values',()=>{
    const report=parseHoldingsLines(lines(['INE263A01024 BHARAT','ELECTRONIC-EQ 19.0 19.0 0 0 0 0 29-07-2026 1,000.00 19,000.00']));expect(report.holdings[0].scrip_name).toBe('BHARAT ELECTRONIC-EQ');expect(report.holdings[0].valuation).toBe('19000.00');
  });
  it('does not mistake an unsupported report for an empty portfolio',()=>{
    expect(()=>parseHoldingsLines(lines(['Unsupported investment report']))).toThrow('No supported');expect(parseHoldingsLines(lines(['Upstox','No holdings'])).holdings).toEqual([]);
  });
  it('parses an actual text-PDF through the same Node extraction path',async()=>{
    const pdf=textPdf([[{text:'UPSTOX',x:40,y:750},{text:holding,x:40,y:730}]]);expect(parseHoldingsLines(await extractPdfLines(pdf)).holdings).toHaveLength(1);
  });
});
