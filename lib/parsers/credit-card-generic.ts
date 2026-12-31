import {normalizeCardText} from './credit-card-text';
import {lineX,type PdfLine} from './pdf-text';
import {normalizeStatementDate,type StatementRow} from './statement';
const DATE=/^(\d{4}-\d{2}-\d{2}|\d{1,2}[/\.\- ](?:[A-Za-z]{3,9}|\d{1,2})[/\.\- ]\d{2,4})(?:\s+|$)/;
const MONEY=/(?<![\w.])[-+]?\d[\d,]*\.\d{2}(?![\d.])/g;
export function parseGenericCreditCardLines(lines:PdfLine[]):StatementRow[]{
 const rows:StatementRow[]=[];let columns:{debit:number;credit:number}|null=null;
 for(const line of lines){
  const text=line.text.trim(),date=DATE.exec(text);
  if(!date){
   const debit=/\b(?:debit|debits|withdrawals)\b/i.exec(text),credit=/\b(?:credit|credits|refunds)\b/i.exec(text);
   if(debit&&credit&&/\bdate\b/i.test(text))columns={debit:lineX(line,debit.index+debit[0].length/2),credit:lineX(line,credit.index+credit[0].length/2)};
   continue;
  }
  // A posting date may follow the transaction date. Never infer a missing year.
  let rest=text.slice(date[0].length);const second=DATE.exec(rest);if(second)rest=rest.slice(second[0].length);
  const matches=[...rest.matchAll(MONEY)];if(!matches.length)continue;
  const amount=matches.at(-1)!,value=amount[0].replace(/,/g,'').replace(/^[-+]/,'');
  const description=normalizeCardText(rest.slice(0,matches[0].index));
  if(!description||/^(?:opening|closing|previous|total|minimum|payment due|balance brought)\b/i.test(description))continue;
  const row:StatementRow={date:normalizeStatementDate(date[1]),description,debit:'',credit:'',balance:''};
  const marker=rest.slice((amount.index||0)+amount[0].length).trim();
  if(/^cr\b/i.test(marker)||/^credit\b/i.test(marker)||amount[0].startsWith('-'))row.credit=value;
  else if(/^dr\b/i.test(marker)||/^debit\b/i.test(marker))row.debit=value;
  else if(columns){
   const center=lineX(line,line.text.indexOf(rest)+(amount.index||0)+amount[0].length/2);
   row[Math.abs(center-columns.debit)<Math.abs(center-columns.credit)?'debit':'credit']=value;
  }else {row.reviewAmount=value;row.reviewNote=`Direction unclear. Amount ${value}: enter Debit for purchases/fees, Credit for refunds or repayments.`;}
  if(matches.length>1){
   row.debit='';row.credit='';delete row.reviewAmount;
   if(columns&&matches.length===2){
    let ambiguous=false;
    for(const item of matches){
     const number=item[0].replace(/,/g,'').replace(/^[-+]/,'');if(Number(number)===0)continue;
     const center=lineX(line,line.text.indexOf(rest)+(item.index||0)+item[0].length/2);
     const side=Math.abs(center-columns.debit)<Math.abs(center-columns.credit)?'debit':'credit';
     if(row[side])ambiguous=true;row[side]=number;
    }
    if(ambiguous||Boolean(row.debit)===Boolean(row.credit)){row.debit='';row.credit='';row.reviewNote='Review the debit/credit columns and INR amount before importing.';}
   }else row.reviewNote='Multiple amounts found. Review the INR amount and direction; currency conversions are not inferred.';
  }
  rows.push(row);
 }
 return rows;
}
