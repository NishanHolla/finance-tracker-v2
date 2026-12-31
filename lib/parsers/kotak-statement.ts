import {InputError} from '../services/ledger-movements';
import {lineX,type PdfLine} from './pdf-text';
import {normalizeStatementDate,type StatementRow} from './statement';

const headerPattern=/^#\s+Date\s+Description\s+Chq\/?Ref\.?\s*No\.?\s+Withdrawal\s*\(Dr\.?\)\s+Deposit\s*\(Cr\.?\)\s+Balance$/i;
const datePattern=/^\d{1,2}\s+[A-Za-z]{3}\s+\d{4}$/;
const moneyPattern=/^-?\d[\d,]*\.\d{2}$/;
const amount=(text:string)=>text.replace(/,/g,'');
const cents=(text:string)=>Math.round(Number(amount(text))*100);
type Columns={date:number;description:number;reference:number;debit:number;credit:number;balance:number};
type Pending={row:StatementRow;narration:string[];references:string[]};

/** Kotak's numbered savings table has separate narration and reference columns. */
export function parseKotakStatement(lines:PdfLine[]):StatementRow[]|null{
 const header=lines.find(line=>headerPattern.test(line.text.trim()));
 if(!header)return null;
 const columns=Object.fromEntries(Object.entries({date:/\bDate\b/i,description:/\bDescription\b/i,reference:/\bChq/i,debit:/\bWithdrawal/i,credit:/\bDeposit/i,balance:/\bBalance/i}).map(([name,pattern])=>[name,lineX(header,pattern.exec(header.text)!.index)-5])) as Columns;
 const cell=(line:PdfLine,left:number,right=Infinity)=>line.spans.filter(span=>span.x>=left-0.5&&span.x<right-0.5).map(span=>span.text).join(' ').trim();
 const rows:StatementRow[]=[];
 let pending:Pending|null=null,active=false,page=0,opening:number|null=null,previous:number|null=null,ended=false;
 const finish=()=>{
  if(!pending)return;
  const description=pending.narration.join(' ').replace(/\s+/g,' ').trim();
  if(!description)throw new InputError(`Kotak row ${rows.length+1} has no readable narration. No data has been imported.`);
  const reference=pending.references.join('');
  pending.row.description=description+(reference?' · Ref: '+reference:'');
  rows.push(pending.row);pending=null;
 };
 for(const line of lines){
  const text=line.text.trim();
  if(line.page!==page){page=line.page;active=false;}
  if(headerPattern.test(text)){active=true;continue;}
  if(/^Account Summary\b|^End of Statement\b|^Important Information\b/i.test(text)){finish();active=false;ended=true;continue;}
  if(ended){
   if(/^Savings Account\s*\(SA\)\s*:/i.test(text)){
    const totals=text.match(/-?\d[\d,]*\.\d{2}/g);
    if(totals?.length===2&&((opening!==null&&cents(totals[0])!==opening)||(previous!==null&&cents(totals[1])!==previous)))throw new InputError('Kotak account summary does not match the parsed opening/closing balances. No data has been imported.');
   }
   continue;
  }
  if(/^Statement Generated\b|^Page\s+\d/i.test(text)){active=false;continue;}
  if(active&&/Opening Balance/i.test(text)){
   const balance=cell(line,columns.balance);
   if(!moneyPattern.test(balance))throw new InputError('Kotak opening balance is unreadable. No data has been imported.');
   opening=previous=cents(balance);continue;
  }
  const serial=cell(line,-Infinity,columns.date),date=cell(line,columns.date,columns.description);
  // Some continuation pages omit the table heading; only a numbered dated row resumes it.
  if(/^\d+$/.test(serial)&&datePattern.test(date)){
   finish();
   if(Number(serial)!==rows.length+1)throw new InputError(`Kotak transaction sequence is incomplete at row ${serial}. No data has been imported.`);
   active=true;
   const debit=cell(line,columns.debit,columns.credit),credit=cell(line,columns.credit,columns.balance),balance=cell(line,columns.balance);
   if(Boolean(debit)===Boolean(credit)||[debit,credit,balance].some(value=>value&&!moneyPattern.test(value))||!balance)throw new InputError(`Kotak row ${serial} has unreadable amount columns. No data has been imported.`);
   if(previous!==null&&previous-(debit?cents(debit):0)+(credit?cents(credit):0)!==cents(balance))throw new InputError(`Kotak running balance does not reconcile at row ${serial}. Review the source PDF; no data has been imported.`);
   previous=cents(balance);
   pending={row:{date:normalizeStatementDate(date),description:'',debit:amount(debit),credit:amount(credit),balance:amount(balance)},narration:[cell(line,columns.description,columns.reference)],references:[cell(line,columns.reference,columns.debit)]};
   continue;
  }
  if(!active||!pending)continue;
  if(serial||date||cell(line,columns.debit))throw new InputError('An unrecognised row was found inside the Kotak transaction table. No data has been imported.');
  const narration=cell(line,columns.description,columns.reference),reference=cell(line,columns.reference,columns.debit);
  if(narration)pending.narration.push(narration);
  if(reference)pending.references.push(reference);
 }
 finish();
 return rows;
}
