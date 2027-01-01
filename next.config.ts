import {createHash} from "node:crypto";
import {readdirSync,readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import type { NextConfig } from "next";

// Fingerprint public application code so deployments cannot reuse older chart payloads.
const cacheHash=createHash('sha256');
cacheHash.update('insights-schema:15');
function hashSource(directory:string){
 if(!existsSync(directory))return;
 for(const entry of readdirSync(directory,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
  if(entry.name==='generated')continue;
  const file=join(directory,entry.name);
  if(entry.isDirectory())hashSource(file);
  else if(/\.(tsx?|m?js|json|css)$/.test(file))cacheHash.update(file).update(readFileSync(file));
 }
}
for(const directory of ['app','lib','prisma'])hashSource(directory);
for(const file of ['next.config.ts','package.json'])cacheHash.update(readFileSync(file));
if(process.env.DATABASE_URL){const database=new URL(process.env.DATABASE_URL);cacheHash.update(database.hostname+database.username+database.pathname);}
const cacheRelease=cacheHash.digest('hex').slice(0,24);

const nextConfig: NextConfig = {
  env:{NEXT_PUBLIC_CACHE_RELEASE:cacheRelease,NEXT_PUBLIC_CACHE_GENERATION:String(Date.now())},
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/api/statement-parser/upload": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/holdings-parser/upload": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
  },
  outputFileTracingExcludes: {
    "/*": ["./local-data/**"],
  },
};

export default nextConfig;
