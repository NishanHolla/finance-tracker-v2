import {describe,it,expect,vi} from 'vitest';
import {workspaceFailure} from '../lib/workspaces/server';
describe('workspace failure diagnostics',()=>{
 it('explains an outdated original-document constraint without exposing query values',async()=>{
  const error=new Error('new row violates check constraint "uploaded_statement_kind_check"');
  const response=workspaceFailure(error);expect(response.status).toBe(503);expect((await response.json()).error).toContain('npm run db:migrate');
 });
 it('explains a stale generated client without echoing the import payload',async()=>{
  const error=new Error('Unknown argument `sourceDetails`. SYNTHETIC_PRIVATE_IMPORT');error.name='PrismaClientValidationError';
  const response=workspaceFailure(error);expect(response.status).toBe(503);const result=await response.json();expect(result.error).toContain('npm run db:generate');expect(result.error).toContain('restart');expect(result.error).not.toContain('SYNTHETIC_PRIVATE_IMPORT');
 });
 it('logs diagnostic identifiers and frames without the potentially sensitive message',async()=>{
  const log=vi.spyOn(console,'error').mockImplementation(()=>{});
  try{
   const error=new Error('SYNTHETIC_PRIVATE_QUERY_VALUE');error.stack='Error: SYNTHETIC_PRIVATE_QUERY_VALUE\n    at archive (project/library.ts:1:1)';
   const response=workspaceFailure(error);expect(response.status).toBe(500);
   const output=log.mock.calls.flat().join(' ');expect(output).toContain('project/library.ts');expect(output).not.toContain('SYNTHETIC_PRIVATE_QUERY_VALUE');
  }finally{log.mockRestore();}
 });
});
