import {describe,it,expect} from 'vitest';
import {runStatementBatch,statementRowsReady} from '../lib/statements/batch';
import {groupPendingNarrations} from '../lib/tags/review';
describe('statement batch processing',()=>{
 it('continues after one failed file and never processes completed files again',async()=>{
  const files=[{id:'first',state:'queued'},{id:'bad',state:'queued'},{id:'last',state:'queued'},{id:'done',state:'imported'}],called:string[]=[];
  const options={items:files,eligible:(item:any)=>item.state==='queued'||item.state==='error',process:async(item:any)=>{called.push(item.id);if(item.id==='bad')throw Error('Unreadable PDF');return {id:item.id};},onStart:()=>{},onSuccess:(item:any)=>{item.state='imported';},onError:(item:any)=>{item.state='error';}};
  expect(await runStatementBatch(options)).toEqual({succeeded:2,failed:1,remaining:0});expect(called).toEqual(['first','bad','last']);
  called.length=0;await runStatementBatch(options);expect(called).toEqual(['bad']);
 });
 it('stops between files without abandoning the in-flight result',async()=>{
  let keepGoing=true;const results:string[]=[];
  const result=await runStatementBatch({items:['a','b','c'],eligible:()=>true,shouldContinue:()=>keepGoing,onStart:()=>{},process:async item=>{keepGoing=false;return item;},onSuccess:(_item,result)=>results.push(result),onError:()=>{}});
  expect(results).toEqual(['a']);expect(result).toEqual({succeeded:1,failed:0,remaining:2});
 });
 it('keeps ambiguous, malformed and oversized files out of ready imports',()=>{
  expect(statementRowsReady([{debit:'1,000.00',credit:''}])).toBe(true);
  for(const row of [{debit:'10',credit:'10'},{debit:'',credit:''},{debit:'-10',credit:''},{debit:'10.001',credit:''},{debit:'NaN',credit:''}])expect(statementRowsReady([row])).toBe(false);
  expect(statementRowsReady([{debit:'0.00',credit:''}])).toBe(false);
  expect(statementRowsReady([{debit:'0.00',credit:''}],{allowZero:true})).toBe(true);
  expect(statementRowsReady([{debit:'0.00',credit:'0.00'}],{allowZero:true})).toBe(false);
  expect(statementRowsReady(Array.from({length:5001},()=>({debit:'10',credit:''})))).toBe(false);
 });
});
describe('persistent narration grouping',()=>{
 const entry=(id:number,source='BANK',changes:any={})=>({id,reviewSource:source,accountId:1,timestamp:new Date('2026-01-01'),direction:'DEBIT',amount:100,notes:'UPI Synthetic Merchant REF123',description:source==='CREDIT_CARD'?'Synthetic Merchant REF456':undefined,effectiveTag:{tagSource:'UNMARKED',automatic:false},...changes});
 it('separates bank/card groups and protects individual, legacy and automatic choices',()=>{
  const groups=groupPendingNarrations([entry(1),entry(2,'CREDIT_CARD'),entry(3,'BANK',{effectiveTag:{tagSource:'TRANSACTION'}}),entry(4,'BANK',{effectiveTag:{tagSource:'UNMARKED_EXCEPTION'}}),entry(5,'BANK',{effectiveTag:{tagSource:'LEGACY'}}),entry(6,'BANK',{effectiveTag:{tagSource:'UNMARKED',automatic:true}})],[]);
  expect(groups).toHaveLength(2);expect(groups.map(group=>group.source).sort()).toEqual(['BANK','CREDIT_CARD']);
 });
 it('retains all group entries while limiting displayed examples',()=>{
  const [group]=groupPendingNarrations(Array.from({length:12},(_,id)=>entry(id)),[]);
  expect(group.count).toBe(12);expect(group.entries).toHaveLength(12);expect(group.transactions).toHaveLength(10);expect(group.amount).toBe(1200);
 });
 it('orders pending narration groups by total amount when requested',()=>{
  const groups=groupPendingNarrations([
   entry(1,'BANK',{amount:25,notes:'UPI Small Shop REF123'}),
   entry(2,'BANK',{amount:9000,notes:'NEFT Large Transfer REF456'}),
   entry(3,'BANK',{amount:120,notes:'POS Medium Store REF789'}),
  ],[],true);
  expect(groups.map(group=>group.amount)).toEqual([9000,120,25]);
 });
 it('does not merge unrelated numeric narrations when no stable phrase is available',()=>{
  expect(groupPendingNarrations([entry(1,'BANK',{notes:'123456'}),entry(2,'BANK',{notes:'987654'})],[])).toHaveLength(2);
 });
});
