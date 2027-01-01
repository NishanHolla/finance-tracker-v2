import {normalizeStatementDate} from './statement';
const MONTH='(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
export const FULL_CARD_DATE=new RegExp(`(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th)?(?:[/ .-]+)${MONTH},?(?:[/ .-]+)\\d{2,4}|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4})`,'i');
export function cardDate(value:string){return normalizeStatementDate(value.replace(/(\d)(st|nd|rd|th)\b/gi,'$1').replace(/,/g,'').replace(/\s+/g,' ').trim());}
export function datePrefix(value:string,period?:{from:string;to:string}|null):{date:string;length:number}|null{
 const full=new RegExp('^'+FULL_CARD_DATE.source+'(?=\\s|[|]|$)','i').exec(value);
 if(full)return {date:cardDate(full[0]),length:full[0].length};
 const compact=new RegExp(`^(\\d{1,2})\\s*(${MONTH})(?:\\s*(\\d{2,4}))?(?=\\s|$)`,'i').exec(value);
 if(!compact)return null;
 if(compact[3])return {date:cardDate(`${compact[1]} ${compact[2]} ${compact[3]}`),length:compact[0].length};
 if(!period)return null;
 const years=new Set([Number(period.from.slice(0,4)),Number(period.to.slice(0,4))]);
 const dates=[...years].map(year=>cardDate(`${compact[1]} ${compact[2]} ${year}`)).filter(date=>Date.parse(date)>=Date.parse(period.from)-65*86400000&&date<=period.to);
 if(dates.length!==1)return null;
 return {date:dates[0],length:compact[0].length};
}
export function statementPeriodFromText(text:string):{from:string;to:string}|null{
 const pattern=new RegExp(`(${FULL_CARD_DATE.source})\\s*(?:-|–|to)\\s*(${FULL_CARD_DATE.source})`,'ig');
 for(const match of text.matchAll(pattern)){try{const from=cardDate(match[1]),to=cardDate(match[2]);if(from<=to&&Date.parse(to)-Date.parse(from)<=65*86400000)return {from,to};}catch{}}
 // AU prints the year only at the end of a period, including across December/January.
 const short=new RegExp(`(\\d{1,2}\\s+${MONTH})\\s*(?:-|–|to)\\s*(${FULL_CARD_DATE.source})`,'ig');
 for(const match of text.matchAll(short)){try{
  const to=cardDate(match[2]);let year=Number(to.slice(0,4)),from=cardDate(`${match[1]} ${year}`);
  if(from>to)from=cardDate(`${match[1]} ${--year}`);
  if(Date.parse(to)-Date.parse(from)<=65*86400000)return {from,to};
 }catch{}}
 return null;
}
