import {describe,it,expect} from 'vitest';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {extractPdfLines} from '../lib/parsers/pdf-text';
import {parseStatementLines} from '../lib/parsers/statement';
import {statementRowsReady} from '../lib/statements/batch';
const manifest=process.env.BANK_STATEMENT_MANIFEST?JSON.parse(await readFile(process.env.BANK_STATEMENT_MANIFEST,'utf8')):[];
const reports:any[]=[];
describe.skipIf(!manifest.length)('private bank statement archive',()=>{
 for(const [index,source] of manifest.entries())it(`bank statement ${index+1} retains rows and reconciles every running balance`,async()=>{
  const bytes=await readFile(source.file);expect(createHash('sha256').update(bytes).digest('hex')===source.sha256,'Original source hash').toBe(true);
  const lines=await extractPdfLines(new Uint8Array(bytes)),rows=parseStatementLines(lines);
  expect(rows.length,'Expected source row count').toBe(source.rows);expect(statementRowsReady(rows),'Every row importable with a clear direction').toBe(true);
  for(let i=1;i<rows.length;i++)expect(Math.round((Number(rows[i-1].balance)+Number(rows[i].credit)-Number(rows[i].debit))*100)===Math.round(Number(rows[i].balance)*100),'Every printed running balance reconciles').toBe(true);
  reports.push({id:'Bank statement '+(index+1),rows:rows.length,runningBalancesVerified:true});
 },45000);
 it('writes an optional aggregate report without private source data',async()=>{if(process.env.BANK_STATEMENT_AUDIT_REPORT)await writeFile(process.env.BANK_STATEMENT_AUDIT_REPORT,JSON.stringify(reports,null,2),{mode:0o600});});
});
