import {snapshotActivity} from '../services/activity-memory';
import {InputError} from '../services/input-error';
import {candidateKey} from '../services/reconciliation-candidates';
import {workspaceDatabase} from './server';
const fields=(row:any,names:string[])=>Object.fromEntries(names.filter(name=>row[name]!==undefined).map(name=>[name,row[name]]));
export async function exportSettings(db:any){
 if(!db.$workspaceId)throw new InputError('Select a workspace before exporting setup.');
 const [accounts,instruments,tags,rules,channels,storedMemories,decisions,snapshot]=await Promise.all([
  db.financialAccount.findMany({include:{product:{include:{bank:true}}}}),db.paymentInstrument.findMany(),db.tag.findMany(),db.narrationTagRule.findMany(),db.narrationChannelRule.findMany(),db.activityMemory.findMany(),db.reconciliationDecision.findMany(),snapshotActivity(db,db.$workspaceId),
 ]);
 const liveKeys=new Set(snapshot.keys),memories=[...storedMemories.filter((m:any)=>!liveKeys.has(m.key)),...snapshot.memories];
 return JSON.parse(JSON.stringify({format:'finance-tracker-settings',version:1,exportedAt:new Date().toISOString(),accounts,instruments,tags,rules,channels,memories,decisions}));
}
export async function importSettings(db:any,userId:number,body:any){
 db=workspaceDatabase(userId,db);
 if(body?.format!=='finance-tracker-settings'||body.version!==1||JSON.stringify(body).length>8_000_000)throw new InputError('Choose a Finance Tracker settings export up to 8 MB.');
 for(const key of ['accounts','instruments','tags','rules','channels','memories','decisions'])if(!Array.isArray(body[key])||body[key].length>20000)throw new InputError('Invalid settings export.');
 const text=(value:any,max=300)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw new InputError('Invalid text in settings export.');return value.trim();};
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRaw`SELECT id FROM public.users WHERE id=${userId} FOR UPDATE`;
  const accountIds=new Map<number,number>(),tagIds=new Map<number,number>(),instrumentIds=new Map<number,number>();
  for(const a of body.accounts){
   const bank=await tx.bank.upsert({where:{name:text(a.product?.bank?.name,100)},create:{name:text(a.product.bank.name,100)},update:{}});
   const type=a.product.type;if(!['SAVINGS','CURRENT','DEBIT_CARD','CREDIT_CARD','WALLET','LOAN','DEMAT','GOLD','FD'].includes(type))throw new InputError('Invalid account type.');
   let product=await tx.accountProduct.findFirst({where:{bankId:bank.id,name:text(a.product.name,200),type}});
   if(!product)product=await tx.accountProduct.create({data:{bankId:bank.id,name:a.product.name,type}});
   const data=fields(a,['nickname','maskedNumber','openedOn','closedOn','isActive','openingBalance','creditLimit','interestRate','statementDay','dueDay','grams','maturityDate','ownerName','identityAliases']);
   if(a.ownerName!=null)text(a.ownerName,100);
   if(a.identityAliases&&JSON.stringify(a.identityAliases).length>20000)throw new InputError('Too many identity aliases.');
   const existing=await tx.financialAccount.findFirst({where:{productId:product.id,maskedNumber:a.maskedNumber||null,nickname:a.nickname||null}});
   const saved=existing||await tx.financialAccount.create({data:{userId,productId:product.id,...data}});
   accountIds.set(a.id,saved.id);
  }
  for(const t of body.tags){
   const name=text(t.name,60),kind=text(t.kind,30);if(!['INCOME','SPENDING','SAVINGS','INVESTMENT','TRANSFER','TAX','CARD_PAYMENT','LOAN_PRINCIPAL','IGNORE'].includes(kind))throw new InputError('Invalid tag kind.');
   const color=/^#[a-f0-9]{6}$/i.test(t.color)?t.color:'#64748b';
   const tag=await tx.tag.upsert({where:{userId_name:{userId,name}},create:{userId,name,kind,color},update:{}});tagIds.set(t.id,tag.id);
  }
  for(const i of body.instruments){const accountId=accountIds.get(i.accountId);if(!accountId)throw new InputError('Missing instrument account.');
   const name=text(i.name,200);if(!['DEBIT_CARD','CREDIT_CARD','UPI','OTHER'].includes(i.kind))throw new InputError('Invalid instrument.');
   const existing=await tx.paymentInstrument.findFirst({where:{accountId,name,kind:i.kind,lastFour:i.lastFour||null}});
   const saved=existing||await tx.paymentInstrument.create({data:{userId,accountId,name,...fields(i,['kind','lastFour','network','benefits','notes','isActive'])}});instrumentIds.set(i.id,saved.id);
  }
  for(const r of body.rules){const tagId=tagIds.get(r.tagId);if(!tagId||!['BOTH','DEBIT','CREDIT'].includes(r.direction))throw new InputError('Invalid narration rule.');const phrase=text(r.phrase),normalizedPhrase=phrase.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');await tx.narrationTagRule.upsert({where:{userId_normalizedPhrase_direction:{userId,normalizedPhrase,direction:r.direction}},create:{userId,tagId,phrase,normalizedPhrase,direction:r.direction,enabled:r.enabled!==false},update:{}});}
  for(const r of body.channels){if(!['UPI','DEBIT_CARD','BANK_TRANSFER','CASH','UNMARKED'].includes(r.channel)||!['BOTH','DEBIT','CREDIT'].includes(r.direction))continue;const phrase=text(r.phrase),normalizedPhrase=phrase.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');await tx.narrationChannelRule.upsert({where:{userId_normalizedPhrase_direction:{userId,normalizedPhrase,direction:r.direction}},create:{userId,channel:r.channel,phrase,normalizedPhrase,direction:r.direction,enabled:r.enabled!==false},update:{}});}
  const rekey=(key:string)=>{const match=/^(BANK|CARD):(\d+):(.+)$/.exec(text(key,200));const accountId=match&&accountIds.get(Number(match[2]));if(!match||!accountId)throw new InputError('Invalid saved activity identity.');return `${match[1]}:${accountId}:${match[3]}`;};
  for(const memory of body.memories){const accountId=accountIds.get(memory.accountId);if(!accountId)throw new InputError('Missing correction account.');const key=rekey(memory.key),raw=memory.data;
   if(raw.userNote!=null&&typeof raw.userNote!=='string'||raw.userNote?.length>2000)throw new InputError('Invalid saved note.');
   const tagId=raw.tagId==null?null:tagIds.get(raw.tagId),selection=raw.selection?{tagId:raw.selection.tagId==null?null:tagIds.get(raw.selection.tagId)}:null;
   const data={source:raw.source,userNote:raw.userNote||null,selection,tagId,hasTagOverride:Boolean(raw.hasTagOverride),paymentChannelOverride:['UPI','DEBIT_CARD','BANK_TRANSFER','CASH','UNMARKED'].includes(raw.paymentChannelOverride)?raw.paymentChannelOverride:null,paymentInstrumentId:instrumentIds.get(raw.paymentInstrumentId)||null};
   await tx.activityMemory.upsert({where:{userId_key:{userId,key}},create:{userId,key,accountId,data},update:{}});
  }
  for(const d of body.decisions){if(!['SELF_TRANSFER','CARD_PAYMENT'].includes(d.type)||!['CONFIRMED','AUTO','REJECTED','DEFERRED','UNDONE'].includes(d.status))throw new InputError('Invalid saved reconciliation decision.');const leftKey=rekey(d.evidence.leftKey),rightKey=rekey(d.evidence.rightKey),key=candidateKey(d.type,leftKey,rightKey);await tx.reconciliationDecision.upsert({where:{userId_key:{userId,key}},create:{userId,key,type:d.type,status:d.status,evidence:{leftKey,rightKey}},update:{}});}
  return {success:true,accounts:accountIds.size,rules:body.rules.length};
 },{timeout:120000,maxWait:15000});
}
