import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {extractPdfLines} from '../lib/parsers/pdf-text';
import {parseStatementLines} from '../lib/parsers/statement';
import {textPdf} from './fixtures/pdf';

type Text={text:string;x:number;y:number};
const header:Text[]=[['#',44],['Date',75],['Description',124],['Chq/Ref. No.',280],['Withdrawal (Dr.)',355],['Deposit (Cr.)',429],['Balance',498]].map(([text,x])=>({text:String(text),x:Number(x),y:750}));
const row=(serial:number,date:string,description:string,debit:string,credit:string,balance:string,y:number):Text[]=>[
 {text:String(serial),x:39,y},{text:date,x:73,y},{text:description,x:119,y},
 ...(debit?[{text:debit,x:365,y}]:[]),...(credit?[{text:credit,x:440,y}]:[]),{text:balance,x:510,y},
];
const opening:Text[]=[{text:'Opening Balance',x:119,y:730},{text:'0.00',x:510,y:730}];
const first=()=>[...header,...opening,...row(1,'02 Oct 2025','CASHBACK EARNED','','50.00','50.00',710),{text:'ONBF-',x:275,y:710},{text:'synthetic-ref',x:275,y:700}];
async function parse(pages:Text[][]){return parseStatementLines(await extractPdfLines(textPdf(pages)));}

describe('Kotak numbered bank account statements',()=>{
 it('parses debit/credit columns, wrapped narration/reference and a continuation page without a heading',async()=>{
  const rows=await parse([first(),[
   {text:'Account Statement 01 Apr 2025 - 31 Mar 2026',x:36,y:790},
   ...row(2,'03 Oct 2025','Merchant 1.00 offer','20.00','','30.00',730),
   {text:'wrapped narration',x:119,y:720},{text:'UPI-fixture',x:275,y:730},
   {text:'Statement Generated on 01 Apr 2026',x:36,y:16},
  ],[{text:'Account Summary',x:36,y:750},{text:'Savings Account (SA): 0.00 30.00',x:36,y:720},{text:'Important Information',x:36,y:700},{text:'Do not append this to a narration',x:119,y:680}]]);
  expect(rows).toEqual([
   {date:'2025-10-02',description:'CASHBACK EARNED · Ref: ONBF-synthetic-ref',debit:'',credit:'50.00',balance:'50.00'},
   {date:'2025-10-03',description:'Merchant 1.00 offer wrapped narration · Ref: UPI-fixture',debit:'20.00',credit:'',balance:'30.00'},
  ]);
 });
 it('blocks missing numbered rows instead of importing an incomplete statement',async()=>{
  await expect(parse([[...first(),...row(3,'03 Oct 2025','Missing predecessor','20.00','','30.00',680)]])).rejects.toThrow('sequence is incomplete');
 });
 it('blocks a direction that contradicts the running balance',async()=>{
  await expect(parse([[...first(),...row(2,'03 Oct 2025','Wrong direction','','20.00','30.00',680)]])).rejects.toThrow('running balance');
 });
 it('blocks unreadable or ambiguous transaction amounts',async()=>{
  await expect(parse([[...first(),...row(2,'03 Oct 2025','Both columns','20.00','20.00','30.00',680)]])).rejects.toThrow('amount columns');
 });
 it('checks the final account summary',async()=>{
  await expect(parse([first(),[{text:'Account Summary',x:36,y:750},{text:'Savings Account (SA): 0.00 99.00',x:36,y:720}]])).rejects.toThrow('account summary');
 });
 it('fails on unexpected table rows rather than silently losing them',async()=>{
  await expect(parse([[...first(),{text:'unreadable date',x:73,y:680},{text:'Missing row',x:119,y:680}]])).rejects.toThrow('unrecognised row');
 });
 it.skipIf(!process.env.KOTAK_STATEMENT_PDF)('reconciles every row in a private statement without saving financial data',async()=>{
  const rows=parseStatementLines(await extractPdfLines(new Uint8Array(readFileSync(process.env.KOTAK_STATEMENT_PDF!))));
  expect(rows.length).toBeGreaterThan(0);
  if(process.env.KOTAK_STATEMENT_EXPECTED_COUNT)expect(rows).toHaveLength(Number(process.env.KOTAK_STATEMENT_EXPECTED_COUNT));
  expect(rows.every(row=>Boolean(row.debit)!==Boolean(row.credit))).toBe(true);
  expect(rows.every(row=>row.description&&!row.reviewNote)).toBe(true);
 });
});
