// A broken ff ligature in this statement's embedded font maps to NUL instead of Unicode.
// The recovery is restricted to the printed merchant phrase verified against the original PDF.
export function normalizeCardText(text:string){
 return text.normalize('NFKC').replace(/(\bcafe\s+co)\s*\u0000\s*(ee\s+day\b)/gi,'$1ff$2').replace(/\s+/g,' ').trim();
}
export function hasUnreadableCardText(text:string){return /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text);}
