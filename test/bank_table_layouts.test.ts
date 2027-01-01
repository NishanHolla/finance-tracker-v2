import { describe, expect, it } from 'vitest';
import { extractPdfLines } from '../lib/parsers/pdf-text';
import { parseStatementLines } from '../lib/parsers/statement';
import { textPdf } from './fixtures/pdf';

const t = (text:string,x:number,y:number) => ({text,x,y});
const hdfcHeader = [t('Date',39,602),t('Narration',144,602),t('Chq./Ref.No.',283,602),t('Value Dt',361,602),t('Withdrawal Amt.',405,602),t('Deposit Amt.',491,602),t('Closing Balance',564,602)];
const summary = [t('STATEMENT SUMMARY :-',33,500),t('Opening Balance',33,480),t('Dr Count',160,480),t('Cr Count',240,480),t('Debits',340,480),t('Credits',450,480),t('Closing Bal',555,480),t('1000.00',33,460),t('1',160,460),t('1',240,460),t('100.00',340,460),t('200.00',450,460),t('1100.00',555,460)];
const hdfcPages = [[...hdfcHeader,t('01/04/26',33,580),t('Merchant long',68,580),t('REF001',292,580),t('01/04/26',362,580),t('100.00',440,580),t('900.00',594,580),t('narration-',68,560),t('Bank footer',68,50)],[t('Customer address must stay out',68,740),t('continued',68,604),t('02/04/26',33,585),t('Refund',68,585),t('REF002',292,585),t('02/04/26',362,585),t('200.00',520,585),t('1100.00',594,585),...summary]];
const hdfcRules = [[{x1:28,y1:78,x2:28,y2:613}],[{x1:28,y1:550,x2:28,y2:615}]];
const unionHeader = [t('Transaction',92,462),t('Debit',373,462),t('Credit',447,462),t('Date',42,454),t('Remarks',233,454),t('Balance(',511,454),t('Id',114,447)];
const unionRows = [t('01-04-2026',28,427),t('S123',110,427),t('UPI/CR/Example',173,432),t('/BANK/handle',173,422),t('1000.00(Cr)',438,427),t('1000.00(Cr)',511,427),t('02-04-2026',28,400),t('S124',110,400),t('UPI/DR/Merchant',173,405),t('/BANK/payment',173,395),t('100.00(Dr)',373,400),t('900.00(Cr)',511,400)];
const parse = async (pages:typeof hdfcPages,rules:typeof hdfcRules=[]) => parseStatementLines(await extractPdfLines(textPdf(pages,undefined,rules)));

describe('HDFC and Union table layouts',()=>{
  it('extracts PDF ruling geometry used to delimit bank narration cells',async()=>{
    const lines=await extractPdfLines(textPdf(hdfcPages,undefined,hdfcRules));
    expect(lines.flatMap(line=>line.tableRules??[])).toContainEqual(hdfcRules[0][0]);
  });
  it('preserves HDFC page continuation and references while excluding addresses, value dates and footers',async()=>{
    const rows=await parse(hdfcPages,hdfcRules);
    expect(rows).toMatchObject([{date:'2026-04-01',description:'Merchant longnarration-continued · Ref: REF001',debit:'100.00',credit:'',balance:'900.00',sourceEvidence:{bank:'HDFC',page:1,valueDate:'2026-04-01'}},{date:'2026-04-02',description:'Refund · Ref: REF002',debit:'',credit:'200.00',balance:'1100.00',sourceEvidence:{bank:'HDFC',page:2,valueDate:'2026-04-02'}}]);
  });
  it('requires HDFC printed totals and transaction counts to reconcile',async()=>{
    await expect(parse(hdfcPages.map(page=>page.map(span=>span.y===460&&span.x===340?{...span,text:'101.00'}:span)),hdfcRules)).rejects.toThrow('totals do not reconcile');
  });
  it('keeps Union centered multiline narrations with the right Cr/Dr cells',async()=>{
    const rows=await parse([[...unionHeader,...unionRows]]);
    expect(rows.map(row=>[row.description,row.debit,row.credit])).toEqual([['UPI/CR/Example/BANK/handle · Ref: S123','','1000.00'],['UPI/DR/Merchant/BANK/payment · Ref: S124','100.00','']]);
  });
  it('rejects a Union suffix that contradicts its debit/credit column',async()=>{
    await expect(parse([[...unionHeader,...unionRows.map(span=>span.text==='100.00(Dr)'?{...span,text:'100.00(Cr)'}:span)]])).rejects.toThrow('direction disagrees');
  });
  it('rejects a Union running balance mismatch',async()=>{
    await expect(parse([[...unionHeader,...unionRows.map(span=>span.text==='900.00(Cr)'?{...span,text:'950.00(Cr)'}:span)]])).rejects.toThrow('running balance');
  });
});
