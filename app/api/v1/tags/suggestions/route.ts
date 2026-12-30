import {NextResponse} from 'next/server';
import {withWorkspace} from '@/lib/workspaces/server';
import {tagsCatalog,enabledRules} from '@/lib/tags/service';
import {resolveTag,orderedRules,protectedCategory} from '@/lib/tags/resolve';
import {narrationSuggestion,suggestedPhrase} from '@/lib/tags/suggestions';
import {InputError} from '@/lib/services/ledger-movements';
export const POST=withWorkspace(async(request,_context,{prisma,id})=>{
 const body=await request.json();
 if(!Array.isArray(body.transactionIds)||body.transactionIds.length>5000||body.transactionIds.some((id:unknown)=>!Number.isSafeInteger(id)||Number(id)<=0))throw new InputError('Provide up to 5,000 imported transaction IDs.');
 const {tags}=await tagsCatalog(prisma,id);
 const rules=orderedRules(await enabledRules(prisma));
 const rows=await prisma.transaction.findMany({where:{id:{in:body.transactionIds},source:'BANK_STATEMENT',status:'POSTED'},include:{tagSelection:{include:{tag:true}},auditLabel:true},orderBy:{timestamp:'asc'}});
 const groups=new Map<string,any>();
 for(const row of rows){
  if(row.tagSelection||protectedCategory(row))continue;
  const resolved=resolveTag(row,rules);if(resolved.tagSource!=='UNMARKED')continue;
  const proposed=narrationSuggestion(row.notes||'',row.direction);
  const phrase=proposed?.phrase||suggestedPhrase(row.notes||'');
  const key=JSON.stringify([phrase||`entry:${row.id}`,row.direction]);
  const tag=proposed?tags.find((tag:any)=>tag.name===proposed.name&&tag.kind===proposed.kind):null;
  const group=groups.get(key)||{key,phrase,direction:row.direction,tagId:tag?.id||null,reason:proposed?.reason||'No confident default match. Choose a category or leave unmarked.',transactions:[],amount:0};
  group.transactions.push({id:row.id,date:new Date(row.timestamp).toISOString().slice(0,10),description:row.notes||'',amount:Number(row.amount)});group.amount+=Number(row.amount);groups.set(key,group);
 }
 return NextResponse.json({tags,groups:[...groups.values()].sort((a,b)=>Number(Boolean(b.tagId))-Number(Boolean(a.tagId))||b.transactions.length-a.transactions.length)}, {headers:{'Cache-Control':'no-store'}});
});
