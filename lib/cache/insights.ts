'use client';
export const INSIGHTS_CACHE_TTL=3*24*60*60*1000;
const DATABASE='finance-insights-cache',STORE='responses',KEYS='crypto',META='metadata',VERSION=4;
const RELEASE=process.env.NEXT_PUBLIC_CACHE_RELEASE||'development-unversioned';
const GENERATION=Number(process.env.NEXT_PUBLIC_CACHE_GENERATION||0);
type Entry={key:string;savedAt:number;data:any};
type EncryptedEntry={key:string;savedAt:number;release:string;iv:Uint8Array;ciphertext:ArrayBuffer};
let initialized=false;
function completed(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function get<T>(db:IDBDatabase,store:string,key:string):Promise<T|undefined>{return new Promise((resolve,reject)=>{const request=db.transaction(store,'readonly').objectStore(store).get(key);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
async function database():Promise<IDBDatabase>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open(DATABASE,VERSION);
  request.onupgradeneeded=()=>{
   // Delete plaintext responses created by earlier releases.
   if(request.result.objectStoreNames.contains(STORE))request.result.deleteObjectStore(STORE);
   request.result.createObjectStore(STORE,{keyPath:'key'});
   if(!request.result.objectStoreNames.contains(KEYS))request.result.createObjectStore(KEYS);
   if(!request.result.objectStoreNames.contains(META))request.result.createObjectStore(META);
  };
  request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};
  request.onerror=()=>reject(request.error);request.onblocked=()=>reject(new Error('Cache upgrade blocked'));
 });
 try{
  const tx=db.transaction([STORE,KEYS,META],'readwrite'),done=completed(tx),metadata=tx.objectStore(META),request=metadata.get('release');
  request.onsuccess=()=>{
   if(request.result?.release!==RELEASE){
    // An older live tab must not reinstate its version after a new tab upgrades.
    if(initialized||Number(request.result?.generation||0)>GENERATION){tx.abort();return;}
    tx.objectStore(STORE).clear();tx.objectStore(KEYS).clear();metadata.put({release:RELEASE,generation:GENERATION},'release');
   }
  };
  await done;initialized=true;return db;
 }catch(error){db.close();throw error;}
}
async function encryptionKey(db:IDBDatabase){
 const existing=await get<CryptoKey>(db,KEYS,'aes-key');if(existing)return existing;
 const generated=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 let chosen=generated;const tx=db.transaction(KEYS,'readwrite'),done=completed(tx),store=tx.objectStore(KEYS),request=store.get('aes-key');
 request.onsuccess=()=>{if(request.result)chosen=request.result;else store.put(generated,'aes-key');};await done;return chosen;
}
const aad=(key:string,savedAt:number)=>new TextEncoder().encode(JSON.stringify([RELEASE,key,savedAt]));
export function insightsCacheKey(workspace:string,query:string){
 let revision='0';try{revision=localStorage.getItem('finance-insights-revision:'+workspace)||'0';}catch{}
 return JSON.stringify([RELEASE,workspace,revision,query]);
}
export async function readInsightsCache(key:string):Promise<Entry|null>{
 let db:IDBDatabase|undefined;
 try{
  db=await database();const entry=await get<EncryptedEntry>(db,STORE,key);if(!entry)return null;
  if(entry.release!==RELEASE||!Number.isFinite(entry.savedAt)||entry.savedAt>Date.now()||Date.now()-entry.savedAt>=INSIGHTS_CACHE_TTL){const tx=db.transaction(STORE,'readwrite'),done=completed(tx);tx.objectStore(STORE).delete(key);await done;return null;}
  const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(entry.iv),additionalData:aad(key,entry.savedAt)},await encryptionKey(db),entry.ciphertext);
  return {key,savedAt:entry.savedAt,data:JSON.parse(new TextDecoder().decode(plaintext))};
 }catch{return null;}finally{db?.close();}
}
export async function writeInsightsCache(key:string,data:any,savedAt:number):Promise<boolean>{
 let db:IDBDatabase|undefined;
 try{
  db=await database();const iv=crypto.getRandomValues(new Uint8Array(12)),secret=await encryptionKey(db);
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(key,savedAt)},secret,new TextEncoder().encode(JSON.stringify(data)));
  const tx=db.transaction([STORE,META],'readwrite'),done=completed(tx),store=tx.objectStore(STORE);
  const release=tx.objectStore(META).get('release');release.onsuccess=()=>{if(release.result?.release!==RELEASE)tx.abort();else store.put({key,savedAt,release:RELEASE,iv,ciphertext});};
  const cursor=store.openCursor();cursor.onsuccess=()=>{const row=cursor.result;if(row){if(row.value.release!==RELEASE||row.value.savedAt<Date.now()-INSIGHTS_CACHE_TTL)row.delete();row.continue();}};
  await done;return true;
 }catch{return false;}finally{db?.close();}
}

export async function clearWorkspaceInsightsCache(workspace:string):Promise<void>{
 try{localStorage.setItem('finance-insights-revision:'+workspace,crypto.randomUUID());}catch{}
 let db:IDBDatabase|undefined;
 try{
  db=await database();const tx=db.transaction(STORE,'readwrite'),done=completed(tx),cursor=tx.objectStore(STORE).openCursor();
  cursor.onsuccess=()=>{const row=cursor.result;if(!row)return;try{if(JSON.parse(String(row.key))[1]===workspace)row.delete();}catch{}row.continue();};
  await done;
 }catch{}finally{db?.close();}
}
