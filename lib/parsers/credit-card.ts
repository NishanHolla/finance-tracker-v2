import {type PdfLine,type PdfSpan} from './pdf-text';
import {type StatementRow} from './statement';
import {parseGenericCreditCardLines} from './credit-card-generic';
import {checkCardSummary} from './credit-card-summary';
import {normalizeCardText,hasUnreadableCardText} from './credit-card-text';
import {resolveMissingCardDates} from './credit-card-date-policy';
import {cardDate,datePrefix,statementPeriodFromText} from './credit-card-dates';
export type CardIssuer='IDFC'|'HDFC'|'SBI'|'AXIS'|'HSBC'|'AU'|'SUPERMONEY'|'JUPITER'|'GENERIC';
export type CardSourceDetails={page:number;row:number;cardLastFour?:string;time?:string;mode?:string;extra?:string;narrationMissing?:boolean;purchaseSummaryExcluded?:boolean;dateInherited?:boolean;textRepaired?:boolean;sourceDateMissing?:boolean;dateEstimated?:boolean;dateBasis?:'RELATED_FEE'|'STATEMENT_END'|'USER_REVIEWED';relatedFeeRow?:number};
export type CardStatementRow=StatementRow&{sourceDetails?:CardSourceDetails};
type Token=PdfSpan&{page:number;line:number;token:number;y:number};
type Anchor={date:string;y:number;x:number;dateEnd:number;line:number;sourceY?:number;time?:string;cardLastFour?:string;dateInherited?:boolean;sourceDateMissing?:boolean};
const MONEY=/(?<![\w.])[-+]?\d[\d,]*(?:\.\d{2})?(?![\d.])/g;
const norm=normalizeCardText;
const nonNarration=/^(?:[\s*]*end\s+of\s+statement|card\s+(?:no\.?|number)\s*:|purchases?\s*(?:&|and)\s*(?:instalments?|installments?)|payments?\s*(?:&|and)\s*(?:other\s*)?credits?|interest\s+rate\s+applicable|available\s+credit\s+limit|opening\s+balance|your\s+transactions|all\s+transactions|transaction\s+details|transactions\s+for|for\s+statement\s+period|(?=[x*\d ]*[x*])[x*\d ]{10,})/i;
export function detectCardIssuer(lines:PdfLine[]):CardIssuer{
 const patterns:[CardIssuer,RegExp][]=[['SUPERMONEY',/utkarsh|super\s*[. ]?\s*money/i],['JUPITER',/edge.*csb|jupiter/i],['IDFC',/idfc|first\s+millennia|first\s+power/i],['HDFC',/hdfc/i],['SBI',/sbi\s*card/i],['AXIS',/axis\s*bank|neo\s+credit\s+card/i],['HSBC',/hsbc/i],['AU',/\bau\s*(?:small\s*finance|credit|bank)|kosmo/i]];
 const first=lines.filter(line=>line.page===1);
 for(const line of first.slice(0,25)){const match=patterns.find(([,pattern])=>pattern.test(line.text));if(match)return match[0];}
 const text=lines.filter(line=>line.page<=2).map(line=>line.text).join('\n');
 if(/rupay\s+transactions\s*-\s*\d{4}/i.test(text))return 'JUPITER';
 return patterns.find(([,pattern])=>pattern.test(text))?.[0]||'GENERIC';
}
function maskedEnding(text:string){const match=/(?:[xX*][xX*\d -]{2,}?)(\d{4})(?!\d)/.exec(text);return match?.[1];}
function amountIn(tokens:Token[],left:number,right:number,y:number,maxDistance:number){
 const parts=tokens.filter(token=>token.x>=left&&token.x<=right&&Math.abs(token.y-y)<=maxDistance).sort((a,b)=>b.y-a.y||a.x-b.x);
 const candidates=parts.flatMap(token=>[...token.text.matchAll(MONEY)].map(match=>({token,value:match[0],distance:Math.abs(token.y-y),offset:match.index||0})));
 candidates.sort((a,b)=>a.distance-b.distance||b.token.x-a.token.x);
 if(!candidates.length)return null;
 const nearest=candidates[0],band=parts.filter(token=>Math.abs(token.y-nearest.token.y)<=3).sort((a,b)=>a.x-b.x);
 return {value:Number(nearest.value.replace(/,/g,'').replace(/^[-+]/,'')).toFixed(2),raw:band.map(token=>token.text).join(' '),token:nearest.token,parts:band};
}
function rowDirection(issuer:CardIssuer,amount:NonNullable<ReturnType<typeof amountIn>>,description:string):'debit'|'credit'|null{
 const raw=norm(amount.raw);
 if(/\bCR\b|\bC\s*$|\bcredit\b/i.test(raw))return 'credit';
 if(/\bDR\b|\bD\s*$|\bdebit\b/i.test(raw))return 'debit';
 if(/[-−]\s*(?:₹|C|Rs\.?|INR)?\s*\d/.test(raw))return 'credit';
 if(issuer==='HDFC')return /\+/.test(raw)?'credit':'debit';
 if(issuer==='HSBC')return 'debit'; // HSBC explicitly suffixes credits with CR.
 if(issuer==='SUPERMONEY'){
  const color=amount.token.color?.toLowerCase();
  if(color&&/^#[0-9a-f]{6}$/.test(color)){const red=parseInt(color.slice(1,3),16),green=parseInt(color.slice(3,5),16),blue=parseInt(color.slice(5,7),16);if(green>red+25&&green>blue+15)return 'credit';}
  if(/\b(?:repayment|payment received|refund|reversal|cashback)\b/i.test(description))return 'credit';
  return 'debit';
 }
 if(issuer==='JUPITER'){
  if(/^(?:refund|repayment|payment received)\b/i.test(description))return 'credit';
  const color=amount.token.color?.toLowerCase();
  if(color&&/^#[0-9a-f]{6}$/.test(color)){const red=parseInt(color.slice(1,3),16),green=parseInt(color.slice(3,5),16),blue=parseInt(color.slice(5,7),16);if(green>red+40&&blue>red+40)return 'credit';if(red<60&&green<60&&blue<60)return 'debit';}
  if(/^(?:refund|repayment|payment received)\b/i.test(description))return 'credit';
  return null;
 }
 return null;
}
export type CardParseAudit={issuer:CardIssuer;sourceRows:number;parsedRows:number;debitRows:number;creditRows:number;unresolvedRows:number;inferredDates:number;statementEndDates:number;zeroRows:number;missingDescriptions:number;issues:string[];period?:{from:string;to:string}|null;summary?:ReturnType<typeof checkCardSummary>;emptyStatement?:boolean;coverage?:{page:number;unassignedAmounts:number;duplicateAmounts:number;unassignedNarration:number}[]};
export function parseCreditCardStatement(lines:PdfLine[]):{rows:CardStatementRow[];audit:CardParseAudit}{
 const issuer=detectCardIssuer(lines),rows:CardStatementRow[]=[];const issues:string[]=[];let sourceRows=0;const coverage:{page:number;unassignedAmounts:number;duplicateAmounts:number;unassignedNarration:number}[]=[];
 if(issuer==='GENERIC'||lines.some(line=>line.y==null)){
  const generic=parseGenericCreditCardLines(lines);return {rows:generic,audit:statistics('GENERIC',generic.length,generic,[])};
 }
 const period=statementPeriodFromText(lines.slice(0,200).map(line=>line.text).join('\n'));
 const firstEnding=maskedEnding(lines.filter(line=>line.page===1).map(line=>line.text).join('\n'));
 for(const page of [...new Set(lines.map(line=>line.page))]){
  const pageLines=lines.map((line,index)=>({...line,index})).filter(line=>line.page===page),width=pageLines[0].pageWidth||595;
  const sectionLines=new Set(pageLines.filter(line=>/^\s*card\s*(?:number|no\.?)\s*:/i.test(line.text)&&(maskedEnding(line.text)||/\bname\b/i.test(line.text))&&!datePrefix(line.text.trim(),period)).map(line=>line.index));
  const tokens:Token[]=pageLines.flatMap(line=>line.spans.map((span,token)=>({...span,page,line:line.index,token,y:span.y??line.y!})));
  const headers=pageLines.filter(line=>/amount/i.test(line.text)&&/(?:transaction|description|details)/i.test(pageLines.filter(other=>Math.abs(other.y!-line.y!)<=12).map(other=>other.text).join(' ')));
  const actualHeaders=headers.filter(line=>/\bdate\b/i.test(pageLines.filter(other=>Math.abs(other.y!-line.y!)<=12).map(other=>other.text).join(' ')));
  const auHeader=pageLines.find(line=>/your\s+transactions/i.test(line.text));
  const jupiterHeader=pageLines.find(line=>/rupay\s+transactions\s*-\s*\d{4}/i.test(line.text));
  if(!actualHeaders.length&&issuer!=='AU'&&!(issuer==='JUPITER'&&jupiterHeader))continue;
  const headerTop=issuer==='AU'?auHeader?.y??Infinity:issuer==='JUPITER'&&jupiterHeader?jupiterHeader.y!:Math.max(...actualHeaders.map(line=>line.y!));
  const headerAmount=actualHeaders.flatMap(line=>line.spans).filter(span=>/\bamounts?\b/i.test(span.text)).sort((a,b)=>b.x-a.x)[0];
  const amountLeft=issuer==='AU'?width*.79:(headerAmount?.x??width*.80)-22;
  const amountRight=issuer==='HSBC'?width*.75:issuer==='SBI'?width*.75:width*.99;
  const anchors:Anchor[]=[];
  for(const line of pageLines){
   if(line.y!>=headerTop-3)continue;
   const first=line.spans[0];if(!first)continue;
   const dateLimit=issuer==='HDFC'?width*.44:issuer==='AU'?width*.12:width*.23;
   if(first.x>dateLimit)continue;
   if(issuer==='AU'){
    const day=line.spans.find(span=>span.x<width*.11&&/^\d{1,2}$/.test(span.text.trim()));if(!day)continue;
    const month=tokens.find(token=>token.x<width*.12&&token.y<day.y!&&day.y!-token.y<24&&/^[A-Za-z]{3,9}\s+\d{2,4}$/.test(token.text.trim()));if(!month)continue;
    const date=cardDate(day.text+' '+month.text);anchors.push({date,y:day.y!,x:day.x,dateEnd:day.x+day.width,line:line.index});
   }else{
    const date=datePrefix(line.text.trim(),period);if(!date)continue;
    const dateSpans=line.spans.filter(span=>span.start<date.length),dateEnd=Math.max(...dateSpans.map(span=>span.x+span.width));
    const time=/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b/i.exec(line.text.slice(date.length));
    anchors.push({date:date.date,y:first.y??line.y!,x:first.x,dateEnd,line:line.index,...(time?{time:time[0]}:{})});
   }
  }
  const footer=pageLines.filter(line=>line.y!<headerTop&&/^(?:account summary|total purchase outstanding|net outstanding balance|\**\s*end of statement)/i.test(line.text.trim())).sort((a,b)=>b.y!-a.y!)[0]?.y??-Infinity;
  let rowAnchors=anchors.filter(anchor=>anchor.y>footer);
  if(issuer==='SBI'||issuer==='SUPERMONEY'){
   // Amount baselines distinguish undated tax rows and charges sharing a date cell.
   const dated=[...rowAnchors].sort((a,b)=>b.y-a.y);
   const cells=tokens.filter(token=>token.x>=amountLeft&&token.x<=amountRight&&token.y<headerTop-3&&token.y>footer&&/\d/.test(token.text)&&[...token.text.matchAll(MONEY)].length>0).sort((a,b)=>b.y-a.y);
   rowAnchors=cells.map((token):Anchor|null=>{
    const nearest=[...dated].sort((a,b)=>Math.abs(a.y-token.y)-Math.abs(b.y-token.y))[0];
    if(issuer==='SBI'){
     const printed=dated.find(anchor=>anchor.line===token.line)||dated.find(anchor=>Math.abs(anchor.y-token.y)<=4);
     if(printed)return {...printed,sourceY:printed.y,y:token.y,line:token.line};
     // Keep the amount row even without a printed date. Resolve it from its fee or statement period below.
     return {date:'',y:token.y,x:0,dateEnd:nearest?.dateEnd??width*.1,line:token.line,sourceDateMissing:true};
    }
    if(!nearest||Math.abs(nearest.y-token.y)>50)return null;
    return {...nearest,sourceY:nearest.y,y:token.y,line:token.line,dateInherited:Math.abs(nearest.y-token.y)>4};
   }).filter((anchor):anchor is Anchor=>anchor!==null);
  }
  rowAnchors.sort((a,b)=>b.y-a.y);sourceRows+=rowAnchors.length;
  const referenceDateEnd=anchors.length?Math.min(...anchors.map(anchor=>anchor.dateEnd)):0;
  const descriptionCandidates=tokens.filter(token=>!sectionLines.has(token.line)&&token.x>referenceDateEnd+2&&token.x<amountLeft&&anchors.some(anchor=>Math.abs(anchor.y-token.y)<12)&&!nonNarration.test(norm(token.text))&&!/^\d{1,2}:\d{2}|^(?:Dr|Cr|D|C)$/i.test(token.text));
  const descriptionLeft=issuer==='AU'?width*.115:issuer==='SUPERMONEY'?(actualHeaders.flatMap(line=>line.spans).find(span=>/^description$/i.test(span.text.trim()))?.x??width*.39):descriptionCandidates.length?Math.min(...descriptionCandidates.map(token=>token.x)):referenceDateEnd+3;
  const descRight=issuer==='IDFC'?width*.54:amountLeft;
  const consumedAmounts=new Map<Token,number>(),consumedNarration=new Set<Token>();
  for(const [index,anchor] of rowAnchors.entries()){
   const previous=rowAnchors[index-1],next=rowAnchors[index+1];
   const above=Math.min(issuer==='AU'?32:45,previous?(previous.y-anchor.y)/2:24),below=Math.min(issuer==='AU'?32:45,next?(anchor.y-next.y)/2:24);
   const band=tokens.filter(token=>token.y<anchor.y+above+.5&&token.y>anchor.y-below-.5);
   const amount=amountIn(band,amountLeft,amountRight,anchor.y,12);
   if(!amount){issues.push(`Page ${page}, row ${index+1}: transaction date has no readable INR amount.`);continue;}
   consumedAmounts.set(amount.token,(consumedAmounts.get(amount.token)||0)+1);
   const before=pageLines.filter(line=>line.y!>anchor.y&&/card\s*(?:number|no\.?)|rupay\s+transactions/i.test(line.text)).sort((a,b)=>a.y!-b.y!)[0];
   const ending=(before?maskedEnding(before.text)||/rupay\s+transactions\s*-\s*(\d{4})/i.exec(before.text)?.[1]:undefined)||firstEnding;
   const narration=band.filter(token=>!sectionLines.has(token.line)&&token.x>=descriptionLeft-2&&token.x<descRight&&token.y<headerTop-3&&token.y>footer&&!nonNarration.test(norm(token.text))&&!/^(?:DR|CR|D|C)$/i.test(token.text)&&!/^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?$/i.test(token.text));
   narration.forEach(token=>consumedNarration.add(token));
   const rawNarration=narration.sort((a,b)=>b.y-a.y||a.x-b.x).map(token=>token.text).join(' ');
   let description=norm(rawNarration);
   const textRepaired=hasUnreadableCardText(rawNarration)&&!hasUnreadableCardText(description);
   const narrationMissing=!description;
   if(narrationMissing)description='Narration not provided in source statement';
   const transactionTime=anchor.time||band.find(token=>token.x<descriptionLeft&&/^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?$/i.test(token.text.trim()))?.text;
   const mode=issuer==='SUPERMONEY'?norm(tokens.filter(token=>Math.abs(token.y-(anchor.sourceY??anchor.y))<4&&token.x>referenceDateEnd+2&&token.x<descriptionLeft-2).sort((a,b)=>b.y-a.y||a.x-b.x).map(token=>token.text).join(' ')):undefined;
   const extra=norm(band.filter(token=>!sectionLines.has(token.line)&&token.x>referenceDateEnd+2&&token.x<amountLeft&&!narration.includes(token)&&!nonNarration.test(norm(token.text))&&!/^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?$/i.test(token.text)&&!(issuer==='SUPERMONEY'&&token.x<descriptionLeft-2)).sort((a,b)=>b.y-a.y||a.x-b.x).map(token=>token.text).join(' '));
   if(issuer==='AU')amount.raw+=' '+band.filter(token=>/^(?:DR|CR)$/i.test(token.text.trim())).map(token=>token.text).join(' ');
   const direction=rowDirection(issuer,amount,description);
   const row:CardStatementRow={date:anchor.date,description,debit:direction==='debit'?amount.value:'',credit:direction==='credit'?amount.value:'',balance:'',sourceDetails:{page,row:index+1,...(ending?{cardLastFour:ending}:{}),...(anchor.dateInherited?{dateInherited:true}:{}),...(anchor.sourceDateMissing?{sourceDateMissing:true}:{}),...(transactionTime?{time:transactionTime}:{}),...(mode?{mode}:{}),...(extra?{extra}:{}),...(narrationMissing?{narrationMissing:true}:{}),...(textRepaired?{textRepaired:true}:{}),...(issuer==='SBI'&&/^#([0-9a-f]{2})\1\1$/i.test(amount.token.color||'')&&parseInt(amount.token.color!.slice(1,3),16)>60?{purchaseSummaryExcluded:true}:{})}};
   if(textRepaired)row.reviewNote='A broken ff ligature in the PDF text layer was recovered from the verified printed merchant phrase.';
   if(narrationMissing)row.reviewNote='This source statement prints no narration for this transaction. Its date, amount and direction were retained.';
   if(!direction){row.reviewAmount=amount.value;row.reviewNote='Debit/credit direction could not be confirmed from this statement layout.';}
   rows.push(row);
  }
  if(rowAnchors.length){
   const top=rowAnchors[0].y+24,bottom=rowAnchors.at(-1)!.y-24;
   const inTable=tokens.filter(token=>token.y<Math.min(top,headerTop-3)&&token.y>Math.max(bottom,footer));
   const amounts=inTable.filter(token=>token.x>=amountLeft&&token.x<=amountRight&&[...token.text.matchAll(MONEY)].length>0&&!inTable.some(label=>label.x<amountLeft&&Math.abs(label.y-token.y)<3&&nonNarration.test(norm(label.text))));
   const descriptions=inTable.filter(token=>!sectionLines.has(token.line)&&token.x>=descriptionLeft-2&&token.x<descRight&&!nonNarration.test(norm(token.text))&&!/^(?:DR|CR|D|C)$/i.test(token.text)&&!/^\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?$/i.test(token.text));
   coverage.push({page,unassignedAmounts:amounts.filter(token=>!consumedAmounts.has(token)).length,duplicateAmounts:[...consumedAmounts.values()].filter(count=>count!==1).length,unassignedNarration:descriptions.filter(token=>!consumedNarration.has(token)).length});
  }
 }
 resolveMissingCardDates(rows,period,issues);
 const audit=statistics(issuer,sourceRows,rows,issues),summary=checkCardSummary(lines,issuer,rows);
 audit.coverage=coverage;
 if(coverage.some(page=>page.unassignedAmounts||page.duplicateAmounts||page.unassignedNarration))audit.issues.push('Source transaction cells were not fully assigned. Review this PDF before importing.');
 audit.period=period;audit.summary=summary;audit.emptyStatement=sourceRows===0&&rows.length===0&&summary.passed&&summary.sourceZeroActivity;
 if(summary.checked&&!summary.passed)audit.issues.push('Parsed debit/credit totals do not match the statement summary. Review this PDF before importing.');
 return {rows,audit};
}
function statistics(issuer:CardIssuer,sourceRows:number,rows:CardStatementRow[],issues:string[]):CardParseAudit{
 for(const [index,row]of rows.entries())if(hasUnreadableCardText(row.description)||Object.values(row.sourceDetails||{}).some(value=>typeof value==='string'&&hasUnreadableCardText(value)))issues.push(`Row ${index+1}: the PDF text contains an unreadable character. Check the original narration before importing.`);
 const populated=(row:CardStatementRow)=>Number(Boolean(row.debit))+Number(Boolean(row.credit));
 return {issuer,sourceRows,parsedRows:rows.length,debitRows:rows.filter(row=>row.debit!=='').length,creditRows:rows.filter(row=>row.credit!=='').length,unresolvedRows:rows.filter(row=>populated(row)!==1).length,inferredDates:rows.filter(row=>row.sourceDetails?.dateEstimated).length,statementEndDates:rows.filter(row=>row.sourceDetails?.dateBasis==='STATEMENT_END').length,zeroRows:rows.filter(row=>(row.debit!==''||row.credit!=='')&&Number(row.debit||row.credit)===0).length,missingDescriptions:rows.filter(row=>row.sourceDetails?.narrationMissing).length,issues};
}
export function parseCreditCardLines(lines:PdfLine[]):CardStatementRow[]{return parseCreditCardStatement(lines).rows;}
