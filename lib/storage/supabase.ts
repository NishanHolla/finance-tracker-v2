import {S3Client,HeadBucketCommand,PutObjectCommand,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {prisma} from '../prisma';
import {createClient} from '@supabase/supabase-js';
import {InputError} from '../services/ledger-movements';
export const MAX_STATEMENT_BYTES=10*1024*1024;
export function statementStorageStatus(){
 const mode=process.env.STATEMENT_STORAGE_MODE||'api';
 const required=mode==='s3'?['SUPABASE_S3_ENDPOINT','SUPABASE_S3_REGION','SUPABASE_S3_ACCESS_KEY_ID','SUPABASE_S3_SECRET_ACCESS_KEY']:['SUPABASE_URL'];
 const missing=required.filter(name=>!process.env[name]||process.env[name]!.includes('YOUR_'));
 if(mode!=='s3'&&(!(process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY)||(process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY)==='YOUR_SERVER_SECRET_KEY'))missing.push('SUPABASE_SECRET_KEY');
 if(!['api','s3'].includes(mode))missing.push('STATEMENT_STORAGE_MODE');
 return {configured:missing.length===0,missing,mode,bucket:process.env.SUPABASE_STATEMENTS_BUCKET||'finance-statements',maxBytes:MAX_STATEMENT_BYTES};
}
export function statementStorage(){
 const status=statementStorageStatus();
 if(!status.configured)throw new InputError('Original-file storage is not configured. Fill the missing Storage fields in the server .env, then run npm run storage:setup.',503);
 if(status.mode==='s3')return s3Storage(status.bucket);
 let url:URL;try{url=new URL(process.env.SUPABASE_URL!);}catch{throw new InputError('Set a valid SUPABASE_URL in the server .env.',503);}
 const local=['localhost','127.0.0.1','::1','[::1]'].includes(url.hostname);
 if((url.protocol!=='https:'&&!(local&&url.protocol==='http:'))||url.username||url.password||url.search||url.hash||!['','/'].includes(url.pathname))throw new InputError('SUPABASE_URL must be the project HTTPS origin, not the Postgres host.',503);
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY!;
 if(key.startsWith('sb_publishable_'))throw new InputError('Storage requires a server secret key, not a publishable key.',503);
 if(!/^[a-z0-9][a-z0-9._-]{1,62}$/.test(status.bucket))throw new InputError('Choose a valid private Storage bucket name.',503);
 const client=createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:init?.signal?AbortSignal.any([init.signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000)})}});
 return {client,origin:url.origin,bucket:status.bucket};
}
export async function privateBucket(client:{storage:{getBucket:(id:string)=>Promise<{data:{public:boolean}|null;error:unknown}>}},bucket:string){
 const {data,error}=await client.storage.getBucket(bucket);
 if(error||!data)throw new InputError('The statement bucket is unavailable. Check the server secret key and run npm run storage:setup.',503);
 if(data.public)throw new InputError('The statement bucket is public. Make it private in Supabase Storage before storing or viewing financial statements.',503);
}

function s3Storage(bucket:string){
 let endpoint:URL;
 try{endpoint=new URL(process.env.SUPABASE_S3_ENDPOINT!);}catch{throw new InputError('Set a valid SUPABASE_S3_ENDPOINT.',503);}
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||!/^https:\/\/[^/]+\.storage\.supabase\.(co|in)\/storage\/v1\/s3\/?$/.test(endpoint.href))throw new InputError('Use the Supabase S3 HTTPS endpoint from Storage settings.',503);
 if(!/^[a-z0-9][a-z0-9._-]{1,62}$/.test(bucket))throw new InputError('Choose a valid private Storage bucket name.',503);
 const origin=endpoint.origin.replace('.storage.supabase.','.supabase.');
 let database:URL;try{database=new URL(process.env.DATABASE_URL!);}catch{throw new InputError('A Supabase DATABASE_URL is required to verify bucket privacy.',503);}
 const project=endpoint.hostname.split('.')[0];
 const databaseProject=database.hostname.match(/^db\.([^.]+)\.supabase\.(?:co|in)$/)?.[1]||decodeURIComponent(database.username).match(/^postgres\.(.+)$/)?.[1];
 if(databaseProject!==project)throw new InputError('S3 storage and DATABASE_URL must identify the same Supabase project to verify bucket privacy.',503);

 const s3=new S3Client({endpoint:endpoint.href.replace(/\/$/,''),region:process.env.SUPABASE_S3_REGION!,forcePathStyle:true,credentials:{accessKeyId:process.env.SUPABASE_S3_ACCESS_KEY_ID!,secretAccessKey:process.env.SUPABASE_S3_SECRET_ACCESS_KEY!},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',maxAttempts:2});
 const client={storage:{
  async getBucket(id:string){
   try{
    await s3.send(new HeadBucketCommand({Bucket:id}),{abortSignal:AbortSignal.timeout(30000)});
    // S3 does not expose Supabase's public flag; read it without altering managed tables.
    const rows=await prisma.$queryRaw<Array<{public:boolean}>>`SELECT public FROM storage.buckets WHERE id = ${id}`;
    return {data:rows[0]||null,error:null};
   }catch{return {data:null,error:new Error('Could not verify private bucket')};}
  },
  from(id:string){return {
   async remove(keys:string[]){
    try{for(const key of keys)await s3.send(new DeleteObjectCommand({Bucket:id,Key:key}),{abortSignal:AbortSignal.timeout(30000)});return {error:null};}catch{return {error:new Error('Object deletion failed')};}
   },
   async upload(key:string,bytes:Buffer,_options:unknown){
    try{await s3.send(new PutObjectCommand({Bucket:id,Key:key,Body:bytes,ContentType:'application/pdf',CacheControl:'no-store',ContentDisposition:'inline'}),{abortSignal:AbortSignal.timeout(60000)});return {error:null};}catch{return {error:new Error('Object upload failed')};}
   },
   async createSignedUrl(key:string,seconds:number,options?:{download?:string}){
    try{
     const signedUrl=await getSignedUrl(s3,new GetObjectCommand({Bucket:id,Key:key,...(options?.download?{ResponseContentDisposition:`attachment; filename="statement.pdf"; filename*=UTF-8''${encodeURIComponent(options.download).replace(/'/g,'%27')}`}:{})}),{expiresIn:seconds});
     return {data:{signedUrl},error:null};
    }catch{return {data:null,error:new Error('Could not sign URL')};}
   }
  };}
 }};
 return {client,origin,bucket};
}
