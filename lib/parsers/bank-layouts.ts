import {InputError} from '../services/input-error';
import {type PdfLine,type PdfSpan} from './pdf-text';
import {normalizeStatementDate,type StatementRow} from './statement';
const date=/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[-/][A-Za-z]{3}[-/]\d{4}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})$/;
const monetary=/^\(?[-+]?\d[\d,]*\.\d{2}\)?$/;
const clean=(value:string)=>value.replace(/,/g,'').replace(/^\((.*)\)$/,'-$1').replace(/^\+/,'');
const cents=(value:string)=>Math.round(Number(clean(value))*100);
const middle=(span:PdfSpan)=>span.x+span.width/2;

/** Read amount cells by their table boundaries, rather than distance to left-aligned labels. */
export function parseBankLayout(lines:PdfLine[]):StatementRow[]|null{
 const dcb=lines.find(line=>/Date\*?\s+Transaction Details\s+Cheque\s+Withdrawals\s+Deposits\s+Balance/i.test(line.text));
 const idfc=lines.find(line=>/Value Date\s+Particulars\s+Debit\s+Credit\s+Balance/i.test(line.text));
 const header=dcb||idfc;if(!header)return null;
 const issuer=dcb?'DCB':'IDFC',find=(pattern:RegExp)=>header.spans.find(span=>pattern.test(span.text))!;
 const debit=find(/^(?:Withdrawals|Debit)$/),credit=find(/^(?:Deposits|Credit)$/),balance=find(/^Balance$/);
 const width=middle(credit)-middle(debit);
 const debitLeft=dcb?debit.x:debit.x-30,creditLeft=dcb?credit.x:(middle(debit)+middle(credit))/2,balanceLeft=dcb?balance.x:(middle(credit)+middle(balance))/2;
 const rows:StatementRow[]=[];
 let previous:number|null=null,totalDebit=0,totalCredit=0;
 const firstDate=lines.flatMap(line=>line.spans).find(span=>span.x<100&&date.test(span.text.trim()));
 if(!firstDate)throw new InputError(`No readable ${issuer} transaction dates found.`);
 const narrationLeft=dcb?find(/^Transaction Details$/).x:firstDate.x+2*width;
 const cheque=idfc?lines.filter(line=>line.page===header.page&&Math.abs((line.y||0)-(header.y||0))<12).flatMap(line=>line.spans).find(span=>span.text==='Cheque'):null;
 const narrationRight=dcb?find(/^Cheque$/).x:cheque?cheque.x-6:debitLeft-50;
 const expected=idfc?summary(lines):null;
 for(const page of [...new Set(lines.map(line=>line.page))]){
  const pageLines=lines.filter(line=>line.page===page),pageHeader=pageLines.find(line=>issuer==='DCB'?/Date\*?\s+Transaction Details/.test(line.text):/Value Date\s+Particulars\s+Debit/.test(line.text));
  const spans=pageLines.flatMap(line=>line.spans.map(span=>({...span,y:span.y??line.y??0})));
  const dates=spans.filter(span=>Math.abs(span.x-firstDate.x)<3&&date.test(span.text.trim())&&(!pageHeader||span.y<(pageHeader.y||0)-10)).sort((a,b)=>b.y-a.y);
  if(!dates.length)continue;
  const rules=pageLines.flatMap(line=>line.tableRules||[]),horizontal=new Map<number,{left:number;right:number}>();
  for(const rule of rules)if(Math.abs(rule.y1-rule.y2)<.1){const y=Math.round(rule.y1*100)/100,old=horizontal.get(y)||{left:Infinity,right:-Infinity};old.left=Math.min(old.left,rule.x1,rule.x2);old.right=Math.max(old.right,rule.x1,rule.x2);horizontal.set(y,old);}
  const dividers=[...horizontal].filter(([,rule])=>rule.left<=narrationLeft&&rule.right>=balanceLeft+50).map(([y])=>y);
  const bounds=(y:number)=>({top:Math.min(...dividers.filter(boundary=>boundary>y+.5)),bottom:Math.max(...dividers.filter(boundary=>boundary<y-.5))});
  const firstBounds=bounds(dates[0].y);
  if(idfc&&rows.length&&Number.isFinite(firstBounds.top)){
   const continuation=spans.filter(span=>span.x>=narrationLeft-3&&span.x<narrationRight&&span.y>firstBounds.top&&span.y<(pageHeader?.y||Infinity)-8&&!/^Opening Balance$/.test(span.text)).sort((a,b)=>b.y-a.y||a.x-b.x).map(span=>span.text.trim()).join('');
   rows[rows.length-1].description+=continuation;
  }

  if(previous===null){
   const opening=pageLines.find(line=>/Opening Balance/.test(line.text)&&!/Total Debit/.test(line.text)&&line.spans.some(span=>span.x>=balanceLeft&&monetary.test(span.text.trim())));
   if(!opening)throw new InputError(`Missing ${issuer} opening balance. No data has been imported.`);
   previous=cents(opening.spans.find(span=>span.x>=balanceLeft&&monetary.test(span.text.trim()))!.text.trim());
   if(expected&&previous!==expected.opening)throw new InputError('Statement opening balances disagree.');
  }
  for(let index=0;index<dates.length;index++){
   const anchor=dates[index],amounts=spans.filter(span=>Math.abs(span.y-anchor.y)<=6&&span.x>=debitLeft&&monetary.test(span.text.trim()));
   const debitCells=amounts.filter(span=>span.x<creditLeft),creditCells=amounts.filter(span=>span.x>=creditLeft&&span.x<balanceLeft),balanceCells=amounts.filter(span=>span.x>=balanceLeft);
   if(debitCells.length+creditCells.length!==1||balanceCells.length!==1)throw new InputError(`${issuer} page ${page}, row ${index+1}: amount columns are incomplete. No data has been imported.`);
   const debitValue=debitCells[0]?clean(debitCells[0].text.trim()):'',creditValue=creditCells[0]?clean(creditCells[0].text.trim()):'',balanceValue=clean(balanceCells[0].text.trim());
   const movement=(creditValue?cents(creditValue):0)-(debitValue?cents(debitValue):0);
   if(previous+movement!==cents(balanceValue))throw new InputError(`${issuer} page ${page}, row ${index+1}: running balance does not reconcile. No data has been imported.`);
   previous=cents(balanceValue);totalDebit+=debitValue?cents(debitValue):0;totalCredit+=creditValue?cents(creditValue):0;
   const ruled=bounds(anchor.y);
   const top=Number.isFinite(ruled.top)?ruled.top:Math.min(pageHeader?(pageHeader.y||0)-10:Infinity,index?(dates[index-1].y+anchor.y)/2:anchor.y+(dcb?6:18));
   const bottom=Number.isFinite(ruled.bottom)?ruled.bottom:index+1<dates.length?(anchor.y+dates[index+1].y)/2:anchor.y-(dcb?8:24);
   const band=spans.filter(span=>span.y<=top&&span.y>bottom&&span.x>=narrationLeft-3&&span.x<debitLeft).sort((a,b)=>b.y-a.y||a.x-b.x);
   const narration=band.filter(span=>span.x<narrationRight).map(span=>span.text.trim()).join(idfc?'':' ').trim();
   const reference=band.filter(span=>span.x>=narrationRight).map(span=>span.text.trim()).join('');
   if(!narration)throw new InputError(`${issuer} page ${page}, row ${index+1}: narration is unreadable.`);
   const valueDate=idfc?spans.find(span=>span.x>firstDate.x+50&&span.x<narrationLeft&&Math.abs(span.y-anchor.y)<2&&date.test(span.text.trim())):null;
   rows.push({date:normalizeStatementDate(anchor.text.trim()),description:narration+(reference?' · Ref: '+reference:''),debit:debitValue,credit:creditValue,balance:balanceValue,sourceEvidence:{bank:issuer,page,...(valueDate?{valueDate:normalizeStatementDate(valueDate.text)}:{})}});
  }
 }
 if(expected&&(totalDebit!==expected.debit||totalCredit!==expected.credit||previous!==expected.closing))throw new InputError('The IDFC statement totals do not reconcile. No data has been imported.');
 return rows;
}
function summary(lines:PdfLine[]){
 const header=lines.findIndex(line=>/^Opening Balance Total Debit Total Credit Closing Balance$/.test(line.text));
 if(header<0)throw new InputError('Missing IDFC statement summary.');
 const values=lines[header+1]?.spans.filter(span=>monetary.test(span.text.trim())).map(span=>cents(span.text.trim()));
 if(values?.length!==4)throw new InputError('Unreadable IDFC statement summary.');
 return {opening:values[0],debit:values[1],credit:values[2],closing:values[3]};
}
