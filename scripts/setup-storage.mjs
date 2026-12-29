import 'dotenv/config';
import {S3Client,HeadBucketCommand,CreateBucketCommand} from '@aws-sdk/client-s3';
import pg from 'pg';
import {createClient} from '@supabase/supabase-js';
const raw=process.env.SUPABASE_URL;
const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket=process.env.SUPABASE_STATEMENTS_BUCKET||'finance-statements';
async function main(){
 if(process.env.STATEMENT_STORAGE_MODE==='s3')return setupS3();
 if(process.env.STATEMENT_STORAGE_MODE&&!['api','s3'].includes(process.env.STATEMENT_STORAGE_MODE))throw new Error('STATEMENT_STORAGE_MODE must be api or s3.');
 if(!raw||!key)throw new Error('Set SUPABASE_URL and SUPABASE_SECRET_KEY in the root .env locally, then retry. Do not paste the secret into chat or commit it.');
 const url=new URL(raw);const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if((url.protocol!=='https:'&&!(local&&url.protocol==='http:'))||url.username||url.password||url.search||url.hash||!['','/'].includes(url.pathname))throw new Error('SUPABASE_URL must be your project HTTPS origin.');
 if(key.startsWith('sb_publishable_'))throw new Error('Use a server secret key for Storage setup.');
 if(!/^[a-z0-9][a-z0-9._-]{1,62}$/.test(bucket))throw new Error('Choose a valid bucket name.');
 const client=createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(30000)})}});
 const existing=await client.storage.getBucket(bucket);
 if(existing.data){if(existing.data.public)throw new Error('This bucket is public. Choose a dedicated private bucket or make it private in Supabase Storage.');console.log('The statement bucket already exists and is private. Existing settings were preserved.');return;}
 if(existing.error&&String(existing.error.statusCode)!=='404'&&!existing.error.message.toLowerCase().includes('not found'))throw new Error('Could not access Storage. Check your project URL and server secret key.');
 const {error}=await client.storage.createBucket(bucket,{public:false,allowedMimeTypes:['application/pdf'],fileSizeLimit:10*1024*1024});
 if(error)throw new Error('Could not create the private bucket. Check Storage permissions and your project settings.');
 console.log('Created the private statement bucket: PDFs only, up to 10 MB. Restart the application to load updated environment settings.');
}
async function setupS3(){
 const required=['SUPABASE_S3_ENDPOINT','SUPABASE_S3_REGION','SUPABASE_S3_ACCESS_KEY_ID','SUPABASE_S3_SECRET_ACCESS_KEY','DATABASE_URL'];
 const missing=required.filter(name=>!process.env[name]||process.env[name].includes('YOUR_'));
 if(missing.length)throw new Error('Fill these fields locally in .env: '+missing.join(', '));
 let endpoint;try{endpoint=new URL(process.env.SUPABASE_S3_ENDPOINT);}catch{throw new Error('Set a valid SUPABASE_S3_ENDPOINT.');}
 if(!/^https:\/\/[^/]+\.storage\.supabase\.(co|in)\/storage\/v1\/s3\/?$/.test(endpoint.href)||endpoint.username||endpoint.password)throw new Error('Use the Supabase S3 HTTPS endpoint from Storage settings.');
 if(!/^[a-z0-9][a-z0-9._-]{1,62}$/.test(bucket))throw new Error('Choose a valid bucket name.');
 const s3=new S3Client({endpoint:endpoint.href.replace(/\/$/,''),region:process.env.SUPABASE_S3_REGION,forcePathStyle:true,credentials:{accessKeyId:process.env.SUPABASE_S3_ACCESS_KEY_ID,secretAccessKey:process.env.SUPABASE_S3_SECRET_ACCESS_KEY},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',maxAttempts:2});
 const database=new URL(process.env.DATABASE_URL);
 const databaseProject=database.hostname.match(/^db\.([^.]+)\.supabase\.(?:co|in)$/)?.[1]||decodeURIComponent(database.username).match(/^postgres\.(.+)$/)?.[1];
 if(databaseProject!==endpoint.hostname.split('.')[0])throw new Error('S3 endpoint and DATABASE_URL must identify the same Supabase project to verify bucket privacy.');
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000,query_timeout:15000});
 try{
  // Inspect only: bucket privacy is a Supabase setting, not an S3 ACL.
  let metadata=await pool.query('SELECT public FROM storage.buckets WHERE id=$1',[bucket]);
  if(metadata.rows[0]?.public)throw new Error('PUBLIC_BUCKET');
  if(!metadata.rows.length){await s3.send(new CreateBucketCommand({Bucket:bucket}),{abortSignal:AbortSignal.timeout(30000)});}
  await s3.send(new HeadBucketCommand({Bucket:bucket}),{abortSignal:AbortSignal.timeout(30000)});
  metadata=await pool.query('SELECT public FROM storage.buckets WHERE id=$1',[bucket]);
  if(!metadata.rows.length||metadata.rows[0].public)throw new Error('PUBLIC_BUCKET');
  console.log('S3 statement bucket is accessible and private. The app enforces PDFs up to 10 MB. Restart the app to load .env changes.');
 }catch(error){throw new Error(error.message==='PUBLIC_BUCKET'?'Choose a private statement bucket in Supabase Storage.':'Could not set up S3 storage. Check the endpoint, region, access key pair, and DATABASE_URL for the same Supabase project.');}
 finally{s3.destroy();await pool.end();}
}
main().catch(error=>{console.error(error.message==='fetch failed'?'Could not reach Supabase Storage. Check your network and project URL.':error.message);process.exitCode=1;});
