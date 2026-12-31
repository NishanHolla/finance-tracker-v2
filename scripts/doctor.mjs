import {config} from 'dotenv';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import {S3Client,HeadBucketCommand,ListBucketsCommand} from '@aws-sdk/client-s3';
import {createClient} from '@supabase/supabase-js';

// Match Next.js development environment precedence while keeping credentials private.
const root=new URL('../',import.meta.url);
for(const name of ['.env.development.local','.env.local','.env.development','.env']){
 config({path:fileURLToPath(new URL(name,root)),quiet:true});
}
let failures=0;
function report(status,label,detail=''){
 if(status==='FAIL')failures++;
 console.log(`${status.padEnd(4)} ${label}${detail?' — '+detail:''}`);
}
function missing(names){return names.filter(name=>!process.env[name]||process.env[name].includes('YOUR_'));}
function explanation(error){
 const codes=new Set();let current=error;
 for(let i=0;current&&i<5;i++,current=current.cause){codes.add(current.code);codes.add(current.name);}
 const has=(...values)=>values.some(value=>codes.has(value));
 if(has('ENOTFOUND','EAI_AGAIN'))return 'DNS lookup failed. Check the hostname and network.';
 if(has('ENETUNREACH','EHOSTUNREACH'))return 'No route to host. Check network access; use the Supabase session pooler on IPv4-only networks.';
 if(has('ECONNREFUSED'))return 'Connection refused. Check the service address and port.';
 if(has('ETIMEDOUT','TimeoutError','AbortError'))return 'Connection timed out. Check network access and service availability.';
 if(has('SELF_SIGNED_CERT_IN_CHAIN','DEPTH_ZERO_SELF_SIGNED_CERT','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','CERT_HAS_EXPIRED','ERR_TLS_CERT_ALTNAME_INVALID'))return 'TLS verification failed. Check the CA file and certificate configuration; keep verification enabled.';
 if(has('28P01','28000'))return 'Database authentication failed. Check the database username and password.';
 if(has('42501'))return 'Database role lacks permission for this read.';
 if(has('42P01','3F000'))return 'Required database table or schema is missing. Run database migrations or check the project.';
 if(has('InvalidAccessKeyId','InvalidClientTokenId','SignatureDoesNotMatch'))return 'S3 credentials or signing configuration rejected. Check the access key pair, endpoint and region.';
 if(has('AuthorizationHeaderMalformed','PermanentRedirect'))return 'Check the S3 endpoint and region against Storage settings.';
 if(has('NoSuchBucket','NotFound')||error?.$metadata?.httpStatusCode===404)return 'Bucket not found. Run npm run storage:setup.';
 if(has('AccessDenied','Forbidden')||[401,403].includes(error?.$metadata?.httpStatusCode))return 'Storage authorization rejected. Check credentials, permissions, endpoint and region.';
 if(has('57014'))return 'Database query timed out.';
 return 'Connection or read failed. Check service availability and the configured connection settings.';
}
async function check(label,action){try{const result=await action();if(result===false)return false;report('PASS',label,result||'');return true;}catch(error){report('FAIL',label,explanation(error));return false;}}
function httpsURL(raw,originOnly=false){
 const url=new URL(raw);
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||(originOnly&&!['','/'].includes(url.pathname)))throw new Error('Invalid URL');
 return url;
}
async function database(){
 if(missing(['DATABASE_URL']).length){report('FAIL','PostgreSQL configuration','Set DATABASE_URL locally.');return;}
 let url;try{url=new URL(process.env.DATABASE_URL);if(!['postgres:','postgresql:'].includes(url.protocol))throw new Error();}catch{report('FAIL','PostgreSQL configuration','DATABASE_URL must be a PostgreSQL connection URL.');return;}
 report('PASS','PostgreSQL configuration');
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,query_timeout:15000,max:1});
 try{
  if(!await check('PostgreSQL connection',async()=>{await pool.query('SELECT 1');}))return;
  await check('Application tables',async()=>{
   const schema=await readFile(new URL('prisma/schema.prisma',root),'utf8');
   const tables=[...schema.matchAll(/@@map\("([^"]+)"\)/g)].map(match=>match[1]);
   const {rows}=await pool.query('SELECT name, to_regclass(\'public.\' || quote_ident(name)) IS NOT NULL AS present FROM unnest($1::text[]) AS name',[tables]);
   const absent=rows.filter(row=>!row.present);
   if(absent.length){report('FAIL','Application schema',`${absent.length} required tables missing. Run npm run db:migrate.`);return false;}
   return `${tables.length} expected tables present.`;
  });
  await check('Saved document types',async()=>{
   const source=await readFile(new URL('lib/storage/document-types.ts',root),'utf8');
   const expected=[...source.matchAll(/\b([A-Z][A-Z0-9_]+):/g)].map(match=>match[1]);
   const {rows}=await pool.query("SELECT pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND t.relname='uploaded_statements' AND c.conname='uploaded_statement_kind_check'");
   const definition=rows[0]?.definition||'';
   const allowed=new Set([...definition.matchAll(/'([A-Z][A-Z0-9_]+)'/g)].map(match=>match[1]));
   const absent=expected.filter(kind=>!allowed.has(kind));
   if(!definition||absent.length){report('FAIL','Saved document types','The document-kind constraint is missing or outdated. Run npm run db:migrate.');return false;}
   return `${expected.length} supported document types accepted.`;
  });
  await check('Database migrations',async()=>{
   const expected=(await readdir(new URL('prisma/migrations/',root),{withFileTypes:true})).filter(entry=>entry.isDirectory()).map(entry=>entry.name);
   const {rows}=await pool.query('SELECT migration_name, finished_at, rolled_back_at FROM public._prisma_migrations');
   const complete=new Set(rows.filter(row=>row.finished_at&&!row.rolled_back_at).map(row=>row.migration_name));
   const pending=expected.filter(name=>!complete.has(name));
   const failed=rows.some(row=>!row.finished_at&&!row.rolled_back_at);
   if(pending.length||failed){report('FAIL','Migration state',`${pending.length} pending; ${failed?'an unresolved migration exists':'no unresolved failures'}. Run npm run db:migrate.`);return false;}
   return `${expected.length} repository migrations applied.`;
  });
 }finally{await pool.end();}
}
async function storage(){
 const mode=process.env.STATEMENT_STORAGE_MODE||'api';
 const bucket=process.env.SUPABASE_STATEMENTS_BUCKET||'finance-statements';
 if(!['s3','api'].includes(mode)){report('FAIL','Storage configuration','STATEMENT_STORAGE_MODE must be api or s3.');return;}
 const names=mode==='s3'?['SUPABASE_S3_ENDPOINT','SUPABASE_S3_REGION','SUPABASE_S3_ACCESS_KEY_ID','SUPABASE_S3_SECRET_ACCESS_KEY']:['SUPABASE_URL'];
 const absent=missing(names);
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(mode==='api'&&(!key||key.includes('YOUR_')))absent.push('SUPABASE_SECRET_KEY');
 if(absent.length){report('FAIL','Storage configuration','Missing: '+absent.join(', '));return;}
 let endpoint;
 try{
  endpoint=httpsURL(mode==='s3'?process.env.SUPABASE_S3_ENDPOINT:process.env.SUPABASE_URL,mode==='api');
  if(mode==='s3'&&!/^https:\/\/[^/]+\.storage\.supabase\.(co|in)\/storage\/v1\/s3\/?$/.test(endpoint.href))throw new Error();
  if(!/^[a-z0-9][a-z0-9._-]{1,62}$/.test(bucket))throw new Error();
 }catch{report('FAIL','Storage configuration','Check the HTTPS endpoint format and bucket name.');return;}
 report('PASS','Storage configuration',`${mode.toUpperCase()} mode; required fields present.`);
 if(mode==='api'){
  if(key.startsWith('sb_publishable_')||key.startsWith('sbp_')){report('FAIL','Storage API key','Use a project server secret key, not a publishable key or personal access token.');return;}
  const client=createClient(endpoint.origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(15000)})}});
  await check('Storage API and bucket privacy',async()=>{
   const {data,error}=await client.storage.getBucket(bucket);
   if(error)throw {$metadata:{httpStatusCode:Number(error.statusCode)}};
   if(!data)throw new Error();
   if(data.public){report('FAIL','Bucket privacy','Bucket is public. Make it private in Supabase Storage.');return false;}
   return 'Bucket is reachable and private.';
  });return;
 }
 const client=new S3Client({endpoint:endpoint.href.replace(/\/$/,''),region:process.env.SUPABASE_S3_REGION,forcePathStyle:true,credentials:{accessKeyId:process.env.SUPABASE_S3_ACCESS_KEY_ID,secretAccessKey:process.env.SUPABASE_S3_SECRET_ACCESS_KEY},maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 try{
  await check('S3 authentication',async()=>{await client.send(new ListBucketsCommand({}),{abortSignal:AbortSignal.timeout(15000)});});
  await check('S3 statement bucket access',async()=>{await client.send(new HeadBucketCommand({Bucket:bucket}),{abortSignal:AbortSignal.timeout(15000)});});
 }finally{client.destroy();}
 if(!process.env.DATABASE_URL){report('FAIL','Bucket privacy','DATABASE_URL is needed to verify Supabase bucket privacy.');return;}
 let db;try{db=new URL(process.env.DATABASE_URL);}catch{report('FAIL','Bucket privacy','DATABASE_URL is invalid.');return;}
 const project=db.hostname.match(/^db\.([^.]+)\.supabase\.(?:co|in)$/)?.[1]||decodeURIComponent(db.username).match(/^postgres\.(.+)$/)?.[1];
 if(project!==endpoint.hostname.split('.')[0]){report('FAIL','Bucket privacy','S3 endpoint and DATABASE_URL must identify the same Supabase project.');return;}
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,query_timeout:15000,max:1});
 try{await check('Bucket privacy',async()=>{
  const {rows}=await pool.query('SELECT public FROM storage.buckets WHERE id=$1',[bucket]);
  if(!rows.length){report('FAIL','Bucket metadata','Bucket missing. Run npm run storage:setup.');return false;}
  if(rows[0].public){report('FAIL','Bucket visibility','Bucket is public. Make it private in Supabase Storage.');return false;}
  return 'Private bucket verified in the same project.';
 });}finally{await pool.end();}
}
console.log('Finance tracker doctor (read-only; credentials and file contents are never printed)\n');
for(const [label,action] of [['Database diagnostics',database],['Storage diagnostics',storage]]){
 try{await action();}catch(error){report('FAIL',label,explanation(error));}
}
console.log(`\n${failures?`${failures} check(s) failed.`:'All connection checks passed.'} No files uploaded or database records changed. Upload/download permissions are not exercised.`);
process.exitCode=failures?1:0;
