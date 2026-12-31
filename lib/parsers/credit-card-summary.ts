import {type PdfLine,type PdfSpan} from './pdf-text';
import {type StatementRow} from './statement';
const numeric=(text:string)=>{const match=/(?<![\w.])[-−]?\d[\d,]*(?:\.\d{2})?(?![\d.])/.exec(text);return match?Math.round(Number(match[0].replace(/,/g,'').replace('−','-'))*100):null;};
type Positioned=PdfSpan&{y:number};
export function statementSummaryAmounts(lines:PdfLine[],issuer:string):{debit:number;credit:number}|null{
 const first=lines.filter(line=>line.page===1),width=first[0]?.pageWidth||595,height=first[0]?.pageHeight||842;
 const spans:Positioned[]=first.flatMap(line=>line.spans.map(span=>({...span,y:span.y??line.y??0})));
 function valueBeside(pattern:RegExp,left=0,right=width,maxValueX=width){
  const label=spans.find(span=>span.x>=left&&span.x<right&&pattern.test(span.text.trim()));if(!label)return null;
  const candidate=spans.filter(span=>span.x>label.x+label.width&&span.x<maxValueX&&Math.abs(span.y-label.y)<=4&&numeric(span.text)!=null).sort((a,b)=>Math.abs(a.y-label.y)-Math.abs(b.y-label.y)||a.x-b.x)[0];
  return candidate?numeric(candidate.text):null;
 }
 function valueBelow(pattern:RegExp){
  const label=spans.find(span=>pattern.test(span.text.trim()));if(!label)return null;
  const middle=label.x+label.width/2;
  const candidate=spans.filter(span=>span.y<label.y-4&&span.y>label.y-48&&Math.abs(span.x+span.width/2-middle)<Math.max(32,label.width/2+12)&&numeric(span.text)!=null).sort((a,b)=>b.y-a.y||Math.abs(a.x+a.width/2-middle)-Math.abs(b.x+b.width/2-middle))[0];
  return candidate?numeric(candidate.text):null;
 }
 const combine=(debits:(number|null)[],credits:(number|null)[])=>[...debits,...credits].every(value=>value!=null)?{debit:debits.reduce<number>((sum,value)=>sum+value!,0),credit:credits.reduce<number>((sum,value)=>sum+value!,0)}:null;
 if(issuer==='IDFC')return combine([valueBeside(/^purchases$/i,0,width*.49,width*.49),valueBeside(/^emi\s*&\s*other\s+debits$/i,0,width*.49,width*.49)],[valueBeside(/^payments?\s*&\s*refunds?$/i,0,width*.49,width*.49)]);
 if(issuer==='HDFC')return combine([valueBelow(/^purchases\/debit$/i),valueBelow(/^finance\s+charges$/i)],[valueBelow(/^payments\/credits$/i)]);
 if(issuer==='SBI')return combine([valueBelow(/^purchases\s*&\s*other$/i),valueBelow(/^fee,?\s*taxes\s*&$/i)],[valueBelow(/^payments,?$/i)]);
 if(issuer==='AXIS'){
  const header=first.find(line=>/previous\s+balance.*payments.*purchase/i.test(line.text));if(!header)return null;
  const row=first.filter(line=>line.y!<header.y!&&line.y!>header.y!-25).sort((a,b)=>b.y!-a.y!).find(line=>line.spans.filter(span=>span.x<width*.75&&/^\d[\d,]*(?:\.\d{2})?(?:\s*(?:Dr|Cr))?$/.test(span.text.trim())).length>=7);if(!row)return null;
  const values=row.spans.filter(span=>span.x<width*.75&&/^\d[\d,]*(?:\.\d{2})?(?:\s*(?:Dr|Cr))?$/.test(span.text.trim())).map(span=>numeric(span.text)!);
  return {debit:values[3]+values[4]+values[5],credit:values[1]+values[2]};
 }
 if(issuer==='HSBC')return combine([valueBelow(/^purchase\s*&\s*other\s+charges/i)],[valueBelow(/^payment\s*&\s*other\s+credits/i)]);
 if(issuer==='AU'){
  const spends=valueBeside(/^total\s+spends$/i,width*.5),emis=valueBeside(/^emis$/i,width*.5),fees=valueBeside(/^fee\s*&\s*charges/i,width*.5),credits=valueBeside(/^payments?\s*&\s*refunds?/i,width*.5);
  return combine([spends,emis,fees],[credits]);
 }
 if(issuer==='SUPERMONEY')return combine([valueBeside(/^transactions\s+and\s+emis$/i,width*.3),valueBeside(/^fees,?\s*interest\s+and\s+taxes$/i,width*.3)],[valueBeside(/^repayments$/i,width*.3),valueBeside(/^transaction\s+reversals\s+and\s+refunds$/i,width*.3)]);
 if(issuer==='JUPITER'){
  // This issuer draws the summary labels as artwork; the nine right-aligned values are text.
  const values=spans.filter(span=>span.x>width*.8&&span.y<height*.48&&numeric(span.text)!=null).sort((a,b)=>b.y-a.y).map(span=>numeric(span.text)!);
  if(values.length!==9)return null;
  return {debit:values[1]+values[2]+values[3]+values[4],credit:values[5]+values[6]+values[7]};
 }
 return null;
}
export function checkCardSummary(lines:PdfLine[],issuer:string,rows:(StatementRow&{sourceDetails?:{purchaseSummaryExcluded?:boolean}})[]){
 const expected=statementSummaryAmounts(lines,issuer);if(!expected)return {checked:false,passed:false,debitsMatch:false,creditsMatch:false,sourceZeroActivity:false};
 const parsed=rows.reduce((sum,row)=>({debit:sum.debit+Math.round(Number(row.debit||0)*100),credit:sum.credit+Math.round(Number(row.credit||0)*100)}),{debit:0,credit:0});
 if(issuer==='SBI')expected.debit+=rows.filter(row=>row.sourceDetails?.purchaseSummaryExcluded).reduce((sum,row)=>sum+Math.round(Number(row.debit||0)*100),0);
 const debitsMatch=parsed.debit===expected.debit,creditsMatch=parsed.credit===expected.credit;
 return {checked:true,passed:debitsMatch&&creditsMatch,debitsMatch,creditsMatch,sourceZeroActivity:expected.debit===0&&expected.credit===0};
}
