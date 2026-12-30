import {narrationSuggestion,suggestedPhrase} from './suggestions';
// The queue is derived from saved entries, so closing a dialog never loses pending work.
export function groupPendingNarrations(rows:any[],tags:any[]){
 const groups=new Map<string,any>();
 for(const row of rows){
  if(row.effectiveTag?.tagSource!=='UNMARKED'||row.effectiveTag?.automatic)continue;
  const description=row.description||row.notes||'',proposed=narrationSuggestion(description,row.direction),phrase=proposed?.phrase||suggestedPhrase(description);
  const key=JSON.stringify([row.reviewSource,phrase||`entry:${row.id}`,row.direction]);
  const tag=proposed?tags.find(t=>t.name===proposed.name&&t.kind===proposed.kind):null;
  const group=groups.get(key)||{key,source:row.reviewSource,phrase,direction:row.direction,tagId:tag?.id||null,reason:proposed?.reason||'No confident default match. Choose a category or leave this for later.',entries:[],transactions:[],count:0,amount:0};
  group.entries.push(row);group.count++;group.amount+=Number(row.amount);
  if(group.transactions.length<10)group.transactions.push({id:row.id,date:new Date(row.timestamp).toISOString().slice(0,10),description,amount:Number(row.amount),account:row.accountName});
  groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>Number(Boolean(b.tagId))-Number(Boolean(a.tagId))||b.count-a.count||a.key.localeCompare(b.key)).map(g=>({...g,amount:Math.round(g.amount*100)/100}));
}
