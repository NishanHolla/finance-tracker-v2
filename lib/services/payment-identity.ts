import type {PdfLine} from '../parsers/pdf-text';
export const identityText=(text:string)=>text.normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'');
export const bankDay=(date:unknown)=>new Date(String(date)).toISOString().slice(0,10);
export const paise=(amount:unknown)=>Math.round(Number(amount)*100);
export function paymentIdentity(narration:string){
 const text=narration.normalize('NFKC').toUpperCase(),references=new Set<string>();
 for(const pattern of [
  /\b(?:UPI[A-Z]{1,3}|IMPS[A-Z]{1,3})[/:](\d{12})\b/g,
  /\b(?:(?:UPI|IMPS)(?:[- /:]+(?:DR|CR|PAY|REC))?|UTR|RRN|REF(?:ERENCE)?(?:\s*(?:NO|NUMBER))?|NEFT(?:[- /:]+(?:DR|CR))?)[ /:#-]+([A-Z0-9]{12,22})\b/g,
  /(?:^|[^A-Z0-9])(HDFC[HN]\d{8,})(?=$|[^A-Z0-9])/g,
  /\bIFT\/(\d{8,})\//g,
 ])for(const match of text.matchAll(pattern))references.add(match[1]);
 if(/\bUPI\b/.test(text)){
  for(const match of text.matchAll(/(?:^|[^0-9])(\d{12})(?=$|[^0-9])/g))if(!/(?:ACCOUNT\s*(?:NO\.?|NUMBER)|A\/C|MOBILE)\s*[:#-]?\s*$/.test(text.slice(Math.max(0,(match.index||0)-30),match.index)))references.add(match[1]);
  for(const match of text.matchAll(/\bREF:\s*0000(\d{12})\b/g))references.add(match[1]);
 }
 const vpas=[...text.matchAll(/([A-Z0-9._-]+)@([A-Z][A-Z0-9.]*)/g)].map(match=>match[1]+'@'+match[2]);
 const ifsc=[...text.matchAll(/(?:^|[^A-Z0-9])([A-Z]{4}0[A-Z0-9]{6})(?=$|[^A-Z0-9])/g)].map(match=>match[1]);
 const endings=[...text.matchAll(/X{2,}(\d{4})\b/g)].map(match=>match[1]);
 const rail=/\bUPI[A-Z]*[/: -]/.test(text)?'UPI':/\bNEFT/.test(text)?'NEFT':/\bIMPS/.test(text)?'IMPS':/\bIFT/.test(text)?'IFT':/\bBBPS/.test(text)?'BBPS':/\bPOS/.test(text)?'POS':/\bATM|\bATW-/.test(text)?'ATM':null;
 return {references:[...references],vpas,ifsc,endings,rail};
}
export function sharedReference(a:string,b:string){const left=new Set(paymentIdentity(a).references);return paymentIdentity(b).references.some(ref=>left.has(ref));}
export function statementIdentity(lines:PdfLine[]){
 const first=lines.filter(line=>line.page===1),header=first.findIndex(line=>/Date.*(?:Narration|Particular|Transaction Details|Remarks)|Opening Balance Total Debit/.test(line.text));
 const top=first.slice(0,header<0?45:header),text=top.map(line=>line.text).join('\n');
 const name=/(?:Customer Name|Account Holder(?: Name)?|Name of (?:the )?Customer|^Name|^Account Name)\s*:?\s*([^\n]+)/mi.exec(text)?.[1]||/^(?:MR\.?|MS\.?|MRS\.?)\s+([^\n]+)/mi.exec(text)?.[1];
 const account=/(?:Account\s*(?:No\.?|Number)|A\/C\s*No\.?)\s*:?\s*(\d{9,20})/i.exec(text)?.[1];
 const ifsc=[...text.matchAll(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g)].map(m=>m[0]);
 return {ownerName:name?.replace(/^(?:MR\.?|MRS\.?|MS\.?)\s+/i,'').replace(/\s+(?:Account|Customer(?:\/CIF)? ID|Cust ID|Branch Name).*$/i,'').trim().slice(0,100)||null,accountEnding:account?.slice(-4)||null,ifsc:[...new Set(ifsc)]};
}
