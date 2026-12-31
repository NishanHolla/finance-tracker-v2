import {describe,it,expect} from 'vitest';
import {parseCreditCardStatement,detectCardIssuer} from '../lib/parsers/credit-card';
import {cardSourceDetails} from '../lib/parsers/card-source-details';
import {datePrefix} from '../lib/parsers/credit-card-dates';
import {extractPdfLines,type PdfLine} from '../lib/parsers/pdf-text';
import {textPdf} from './fixtures/pdf';
type Cell={text:string;x:number;y:number;color?:string};
function lines(cells:Cell[]):PdfLine[]{
 const groups=new Map<number,Cell[]>();for(const cell of cells)groups.set(cell.y,[...(groups.get(cell.y)||[]),cell]);
 return [...groups].sort((a,b)=>b[0]-a[0]).map(([y,cells])=>{let text='';const spans=cells.sort((a,b)=>a.x-b.x).map(cell=>{if(text)text+=' ';const start=text.length;text+=cell.text;return {...cell,width:cell.text.length*3,height:8,start,end:text.length};});return {text,spans,page:1,y,pageWidth:600,pageHeight:842};});
}
const cell=(text:string,x:number,y:number,color?:string)=>({text,x,y,color});
const header=(issuer:string,desc=110,amount=500)=>[cell(issuer,30,800),cell('Date',30,600),cell('Transaction Details',desc,600),cell('Amount',amount,600)];
const period=cell('24 Nov 2026 to 23 Dec 2026',30,760);
describe('issuer-specific credit-card layouts',()=>{
 it('retains IDFC blank source narrations, explicit zero amounts and supplementary columns',()=>{
  const {rows}=parseCreditCardStatement(lines([...header('IDFC FIRST'),cell('01/12/2026',30,550),cell('0.00 DR',500,550),cell('02/12/2026',30,520),cell('Synthetic merchant',110,520),cell('continued reference',110,510),cell('USD 1.00',360,520),cell('85.00 DR',500,520)]));
  expect(rows).toHaveLength(2);expect(rows[0]).toMatchObject({debit:'0.00',sourceDetails:{narrationMissing:true}});expect(rows[1].description).toBe('Synthetic merchant continued reference');expect(rows[1].sourceDetails?.extra).toBe('USD 1.00');
 });
 it('creates separate SBI tax rows linked to a matching dated fee with D/C directions',()=>{
  const {rows,audit}=parseCreditCardStatement(lines([...header('SBI CARD',110,390),cell('01/12/2026',30,550),cell('Membership fee (EXCL TAX 18.00)',110,550),cell('100.00 D',390,550),cell('IGST @18.00%',110,538),cell('18.00 D',390,538),cell('02/12/2026',30,526),cell('Payment received',110,526),cell('118.00 C',390,526)]));
  expect(rows.map(row=>[row.date,row.debit,row.credit])).toEqual([['2026-12-01','100.00',''],['2026-12-01','18.00',''],['2026-12-02','','118.00']]);expect(rows[1].description).toBe('IGST @18.00%');expect(rows[1].sourceDetails).toMatchObject({dateInherited:true,sourceDateMissing:true,dateEstimated:true,dateBasis:'RELATED_FEE',relatedFeeRow:1});expect(audit.issues).toEqual([]);
 });
 it('separates SuperMoney charges sharing one date and preserves modes',()=>{
  const {rows}=parseCreditCardStatement(lines([...header('Utkarsh SuperMoney',235,540),period,cell('9th Dec, 2026',30,543),cell('UPI',122,543),cell('Synthetic merchant',235,550),cell('3000.00',540,549),cell('Related fee',235,538),cell('5.90',540,537),cell('10th Dec, 2026',30,510),cell('UPI',122,510),cell('Refund merchant',235,510),cell('30.00',540,510,'#008040')]));
  expect(rows).toHaveLength(3);expect(rows.map(row=>[row.debit,row.credit])).toEqual([['3000.00',''],['5.90',''],['','30.00']]);expect(rows[0].date).toBe(rows[1].date);expect(rows[0].description).toBe('Synthetic merchant');expect(rows[1].description).toBe('Related fee');expect(rows[0].sourceDetails?.mode).toBe('UPI');
 });
 it('handles HDFC plus credits and wrapped references without using merchant names for direction',()=>{
  const {rows}=parseCreditCardStatement(lines([...header('HDFC BANK',280,530),cell('01/12/2026',200,550),cell('Synthetic purchase',280,550),cell('continued ref',280,540),cell('100.00',530,550),cell('02/12/2026',200,510),cell('Unlabelled merchant',280,510),cell('+ 25.00',530,510)]));
  expect(rows.map(row=>[row.debit,row.credit])).toEqual([['100.00',''],['','25.00']]);expect(rows[0].description).toBe('Synthetic purchase continued ref');
 });
 it('excludes HSBC balance totals and accepts a prior-period transaction date printed without a year',()=>{
  const {rows}=parseCreditCardStatement(lines([...header('HSBC',100,380),period,cell('43xx xxxx xxxx 1234',30,720),cell('43xx xxxx xxxx 5678',300,720),cell('23NOV',30,550),cell('Joining fee',100,550),cell('100.00',380,550),cell('28NOV',30,520),cell('Refund',100,520),cell('10.00 CR',380,520),cell('TOTAL PURCHASE OUTSTANDING',100,490),cell('90.00',380,490),cell('23DEC',30,450),cell('NET OUTSTANDING BALANCE',100,450),cell('90.00',380,450)]));
  expect(rows).toHaveLength(2);expect(rows[0].date).toBe('2026-11-23');expect(rows[0].sourceDetails?.cardLastFour).toBe('1234');expect(rows[1].credit).toBe('10.00');
 });
 it('reconstructs AU day/month lines and vertically offset Dr/Cr badges',()=>{
  const {rows}=parseCreditCardStatement(lines([cell('AU CREDIT CARD',30,800),cell('Your Transactions',30,600),cell('03',30,550),cell('Dec 26',30,538),cell('Synthetic merchant',110,550),cell('reference continued',110,540),cell('80.00',510,545),cell('Dr',510,533),cell('04',30,500),cell('Dec 26',30,488),cell('Synthetic adjustment',110,500),cell('20.00',510,495),cell('Cr',510,483)]));
  expect(rows.map(row=>[row.date,row.debit,row.credit])).toEqual([['2026-12-03','80.00',''],['2026-12-04','','20.00']]);expect(rows[0].description).toBe('Synthetic merchant reference continued');
 });
 it('reads Jupiter credits from PDF paint colour, whole-rupee amounts and transaction times',async()=>{
  const p=(text:string,x:number,y:number)=>({text,x,y});
  const pdf=textPdf([[p('Rupay Transactions - 1234',30,700),p('01 Dec 2026',30,650),p('12:34:56',30,638),p('Synthetic merchant',150,650),{...p('1000',520,650),color:[0,0,0]},{...p('02 Dec 2026',30,600),color:[0,0,0]},p('Another merchant',150,600),{...p('4000',520,600),color:[0.1,0.7,0.7]}]],{width:600,height:842});
  const {rows}=parseCreditCardStatement(await extractPdfLines(pdf,{colors:true}));expect(rows.map(row=>[row.debit,row.credit])).toEqual([['1000.00',''],['','4000.00']]);expect(rows[0].sourceDetails).toMatchObject({time:'12:34:56',cardLastFour:'1234'});
 });
 it('keeps Axis explicit credit directions and does not mistake payment references for issuer identity',()=>{
  const source=lines([...header('AXIS BANK'),cell('01/12/2026',30,550),cell('Synthetic refund',110,550),cell('10.00 Cr',500,550)]);expect(parseCreditCardStatement(source).rows[0].credit).toBe('10.00');expect(detectCardIssuer(lines([...header('SBI CARD'),cell('HDFC PAYMENT',110,550)]))).toBe('SBI');
 });
 it('excludes the full cardholder caption while preserving names in actual Axis transactions',()=>{
  const {rows,audit}=parseCreditCardStatement(lines([...header('AXIS BANK'),cell('Card No: 1234xxxx5678',100,570),cell('Name SAMPLE HOLDER',250,570),cell('01/12/2026',30,550),cell('Name Merchant Services',110,550),cell('100.00 Dr',500,550)]));
  expect(rows[0].description).toBe('Name Merchant Services');expect(rows[0].sourceDetails?.extra).toBeUndefined();expect(rows[0].sourceDetails?.cardLastFour).toBe('5678');expect(audit.coverage?.[0].unassignedNarration).toBe(0);
 });
 it('links undated SBI tax to the printed matching fee instead of nearby cashback or refunds',()=>{
  const {rows,audit}=parseCreditCardStatement(lines([...header('SBI CARD',110,390),cell('02 Dec 2026 to 01 Jan 2027',30,760),cell('01/12/2026',30,550),cell('Cashback credit',110,550),cell('50.00 C',390,550),cell('10/12/2026',30,538),cell('Service fees (EXCL TAX 3.60)',110,538),cell('20.00 D',390,538),cell('29/12/2026',30,526),cell('Fuel surcharge waiver',110,526),cell('10.00 C',390,526),cell('IGST DB @ 18.00%',110,514),cell('3.60 D',390,514)]));
  expect(rows[3]).toMatchObject({date:'2026-12-10',debit:'3.60',sourceDetails:{sourceDateMissing:true,dateInherited:true,dateEstimated:true,dateBasis:'RELATED_FEE',relatedFeeRow:2}});expect(audit.inferredDates).toBe(1);expect(audit.statementEndDates).toBe(0);
 });
 it('uses a labelled statement-end estimate for undated SBI markup and its tax',()=>{
  const {rows,audit}=parseCreditCardStatement(lines([...header('SBI CARD',110,390),cell('04 Dec 2026 to 03 Jan 2027',30,760),cell('03/12/2026',30,550),cell('Cashback credit',110,550),cell('50.00 C',390,550),cell('Foreign currency markup (EXCL TAX 18.00)',110,538),cell('100.00 D',390,538),cell('IGST DB @ 18.00%',110,526),cell('18.00 D',390,526)]));
  expect(rows.slice(1).map(row=>row.date)).toEqual(['2027-01-03','2027-01-03']);expect(rows.slice(1).every(row=>row.sourceDetails?.dateBasis==='STATEMENT_END'&&row.sourceDetails.dateEstimated&&row.sourceDetails.sourceDateMissing)).toBe(true);expect(rows[1].reviewNote).toContain('estimate');expect(audit.statementEndDates).toBe(2);expect(audit.issues).toEqual([]);
 });
 it('does not guess between multiple matching fees or use a neighbour when no period exists',()=>{
  const source=[...header('SBI CARD',110,390),cell('04 Dec 2026 to 03 Jan 2027',30,760),cell('10/12/2026',30,550),cell('Membership fee (EXCL TAX 18.00)',110,550),cell('100.00 D',390,550),cell('11/12/2026',30,538),cell('Service fee (EXCL TAX 18.00)',110,538),cell('100.00 D',390,538),cell('IGST DB @ 18.00%',110,526),cell('18.00 D',390,526)];
  expect(parseCreditCardStatement(lines(source)).rows[2].sourceDetails?.dateBasis).toBe('STATEMENT_END');
  const withoutPeriod=source.filter(cell=>!cell.text.includes(' to '));const parsed=parseCreditCardStatement(lines(withoutPeriod));expect(parsed.rows[2].date).toBe('');expect(parsed.audit.issues.join()).toContain('no source date');
 });
 it('fails coverage on dated rows without amounts and fails reconciliation on incorrect directions',()=>{
  const base=[...header('IDFC FIRST'),cell('Purchases',30,740),cell('100.00',200,740),cell('EMI & Other Debits',30,720),cell('0.00',200,720),cell('Payments & Refunds',30,700),cell('0.00',200,700)];
  expect(parseCreditCardStatement(lines([...base,cell('01/12/2026',30,550),cell('Merchant',110,550)])).audit.issues.join()).toContain('no readable');
  const {audit}=parseCreditCardStatement(lines([...base,cell('01/12/2026',30,550),cell('Merchant',110,550),cell('100.00 CR',500,550)]));expect(audit.summary?.passed).toBe(false);expect(audit.issues.join()).toContain('totals do not match');
 });
 it('recovers the verified broken ff ligature and blocks unknown unreadable narration glyphs',()=>{
  const source=(description:string)=>lines([...header('IDFC FIRST'),cell('01/12/2026',30,550),cell(description,110,550),cell('70.00 DR',500,550)]);
  const repaired=parseCreditCardStatement(source('Cafe Co \u0000 ee Day Fixture'));
  expect(repaired.rows[0].description).toBe('Cafe Coffee Day Fixture');expect(repaired.rows[0].sourceDetails?.textRepaired).toBe(true);expect(repaired.audit.issues).toEqual([]);
  const unknown=parseCreditCardStatement(source('Unknown \u0000 merchant'));expect(unknown.audit.issues.join()).toContain('unreadable character');
 });
 it('validates source metadata and infers year rollover using the statement period',()=>{
  expect(cardSourceDetails({page:1,row:2,extra:'Foreign currency detail',dateInherited:true,unexpected:'discard'})).toEqual({page:1,row:2,extra:'Foreign currency detail',dateInherited:true});expect(()=>cardSourceDetails({page:1,row:1,cardLastFour:'123456'})).toThrow();
  expect(cardSourceDetails({page:1,row:2,sourceDateMissing:true,dateEstimated:true,dateBasis:'RELATED_FEE',relatedFeeRow:1})).toMatchObject({dateBasis:'RELATED_FEE',relatedFeeRow:1,dateEstimated:true});
  expect(()=>cardSourceDetails({page:1,row:1,dateBasis:'GUESS'})).toThrow();expect(()=>cardSourceDetails({page:1,row:1,relatedFeeRow:0})).toThrow();
  expect(datePrefix('29DEC Merchant',{from:'2026-12-24',to:'2027-01-23'})?.date).toBe('2026-12-29');
 });
});
