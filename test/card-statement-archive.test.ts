import {describe,it,expect} from 'vitest';
import {readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {extractPdfLines} from '../lib/parsers/pdf-text';
import {parseCreditCardStatement} from '../lib/parsers/credit-card';
import {cardSourceDetails} from '../lib/parsers/card-source-details';
import {statementRowsReady} from '../lib/statements/batch';

// Optional private corpus: source documents and extracted financial data stay outside fixtures.
const archive=process.env.CARD_STATEMENT_ARCHIVE;
async function pdfFiles(directory:string):Promise<string[]>{
 const entries=await readdir(directory,{withFileTypes:true}),files:string[]=[];
 for(const entry of entries){const full=path.join(directory,entry.name);if(entry.isDirectory())files.push(...await pdfFiles(full));else if(/\.pdf$/i.test(entry.name))files.push(full);}
 return files.sort();
}
const files=archive?await pdfFiles(archive):[];
const reports:Record<string,string|number|boolean|undefined>[]=[];
describe.skipIf(!archive)('private credit-card archive',()=>{
 it('contains the expected document count',()=>{expect(files.length>0).toBe(true);if(process.env.CARD_STATEMENT_EXPECTED_COUNT)expect(files.length).toBe(Number(process.env.CARD_STATEMENT_EXPECTED_COUNT));});
 for(const [index,file] of files.entries())it(`statement ${String(index+1).padStart(3,'0')} passes fresh extraction, source coverage and debit/credit reconciliation`,async()=>{
  const {rows,audit}=parseCreditCardStatement(await extractPdfLines(new Uint8Array(await readFile(file)),{colors:true}));
  // Assertions deliberately exclude original filenames, narration and financial amounts.
  expect(audit.issuer!=='GENERIC','Recognised issuer').toBe(true);
  expect(audit.issues).toEqual([]);expect(audit.summary?.checked).toBe(true);expect(audit.summary?.passed).toBe(true);
  expect(audit.sourceRows===rows.length,'Every source row retained').toBe(true);expect(audit.unresolvedRows).toBe(0);
  expect(rows.length?statementRowsReady(rows,{allowZero:true}):audit.emptyStatement===true,'Importable rows or verified zero activity').toBe(true);
  expect(rows.every(row=>Boolean(row.description&&row.date&&row.sourceDetails)),'Complete source metadata').toBe(true);
  rows.forEach(row=>cardSourceDetails(row.sourceDetails));
  expect(audit.coverage?.every(page=>page.unassignedAmounts===0&&page.duplicateAmounts===0&&page.unassignedNarration===0)).toBe(true);
  reports[index]={id:`Statement ${index+1}`,issuer:audit.issuer,rows:rows.length,debitRows:audit.debitRows,creditRows:audit.creditRows,zeroRows:audit.zeroRows,sourceBlankNarrations:audit.missingDescriptions,emptyStatement:audit.emptyStatement,summaryVerified:true,sourceCoverageVerified:true};
 },45000);
 it('optionally writes a report without filenames, narrations or amounts',async()=>{
  if(process.env.CARD_STATEMENT_AUDIT_REPORT)await writeFile(process.env.CARD_STATEMENT_AUDIT_REPORT,JSON.stringify(reports,null,2)+'\n',{mode:0o600});
 });
});
