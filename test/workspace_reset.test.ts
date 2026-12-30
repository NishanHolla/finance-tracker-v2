import {describe,it,expect,vi} from 'vitest';
import {resetWorkspace} from '../lib/workspaces/reset';
function fixture(){
 const deleted=vi.fn();
 const tx:any={$queryRaw:vi.fn(),user:{findUnique:async()=>({id:7,name:'Test workspace'}),update:vi.fn()},uploadedStatement:{findMany:async()=>[],deleteMany:deleted},auditDocument:{findMany:async()=>[],deleteMany:deleted}};
 return {tx,deleted,db:{$transaction:async(callback:any)=>callback(tx)}};
}
describe('workspace reset safeguards',()=>{
 it('rejects a wrong confirmation before touching files or records',async()=>{
  const {db,deleted}=fixture(),files=vi.fn();
  await expect(resetWorkspace(db,7,'RESET Another workspace',files)).rejects.toThrow('exact confirmation');
  expect(files).not.toHaveBeenCalled();expect(deleted).not.toHaveBeenCalled();
 });
 it('retains database records when file cleanup fails so reset can be retried',async()=>{
  const {db,deleted}=fixture();
  await expect(resetWorkspace(db,7,'RESET Test workspace',async()=>{throw Error('Storage unavailable');})).rejects.toThrow('Storage unavailable');
  expect(deleted).not.toHaveBeenCalled();
 });
 it('blocks active uploads before deleting files',async()=>{
  const {db,tx,deleted}=fixture(),files=vi.fn();
  tx.uploadedStatement.findMany=async()=>[{status:'PENDING',updatedAt:new Date()}];
  await expect(resetWorkspace(db,7,'RESET Test workspace',files)).rejects.toThrow('upload is still pending');
  expect(files).not.toHaveBeenCalled();expect(deleted).not.toHaveBeenCalled();
 });
});
