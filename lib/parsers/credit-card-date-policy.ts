import type {CardStatementRow} from './credit-card';

const cents=(value:string)=>Math.round(Number(value.replace(/,/g,''))*100);
const printedTax=/\bEXCL(?:UDING)?\.?\s+TAX(?:ES)?\s*[:(]?\s*(?:₹|INR)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i;

// A blank source date must not inherit the date of an unrelated neighbouring payment.
export function resolveMissingCardDates(rows:CardStatementRow[],period:{from:string;to:string}|null,issues:string[]){
 for(const row of rows){
  const details=row.sourceDetails;
  if(!details?.sourceDateMissing)continue;
  const tax=/\b(?:IGST|CGST|SGST|GST)\b/i.test(row.description)&&row.debit!=='';
  const candidates=tax?rows.filter(parent=>{
   if(parent===row||parent.debit===''||parent.sourceDetails?.sourceDateMissing||!parent.date||parent.sourceDetails?.page!==details.page)return false;
   if(!/\b(?:fee|fees|markup)\b/i.test(parent.description))return false;
   const match=printedTax.exec(parent.description);
   return Boolean(match&&cents(match[1])===cents(row.debit));
  }):[];
  let note:string;
  if(candidates.length===1){
   const parent=candidates[0];
   row.date=parent.date;details.dateBasis='RELATED_FEE';details.relatedFeeRow=parent.sourceDetails!.row;
   note=`No date is printed for this tax row. Its date is inferred from fee row ${details.relatedFeeRow}, whose printed tax amount matches.`;
  }else if(period){
   row.date=period.to;details.dateBasis='STATEMENT_END';
   note='No reliable transaction date is printed for this row. The statement end date is used as an estimate; review or replace it before importing if needed.';
  }else{
   row.date='';
   note='No reliable transaction date or statement period is printed for this row.';
   issues.push(`Page ${details.page}, row ${details.row}: no source date or reliable date basis is available.`);
  }
  details.dateEstimated=true;details.dateInherited=true;
  row.reviewNote=[row.reviewNote,note].filter(Boolean).join(' ');
 }
}

export function cardDateNote(details?:{dateBasis?:string;relatedFeeRow?:number;dateInherited?:boolean}){
 if(details?.dateBasis==='RELATED_FEE')return `Date inferred from fee row ${details.relatedFeeRow}`;
 if(details?.dateBasis==='STATEMENT_END')return 'Estimated date: statement end; source date blank';
 if(details?.dateBasis==='USER_REVIEWED')return 'Date selected during review; source date blank';
 return details?.dateInherited?'Date shared with adjacent source entry':'';
}
