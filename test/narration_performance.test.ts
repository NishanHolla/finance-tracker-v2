import {describe,it,expect,vi} from 'vitest';
import {Prisma} from '@prisma/client';
import {DEFAULT_TAGS} from '../lib/tags/constants';
import {tagCatalogRows} from '../lib/tags/catalog';
import {narrationReview,changeNarrationReview} from '../lib/services/narration-review';
import {previewRule} from '../lib/tags/service';
const date='2026-01-01T12:00:00.000';
const tags=DEFAULT_TAGS.map((tag,index)=>({...tag,id:index+1,userId:99,createdAt:date,updatedAt:date}));
const dining=tags.find(tag=>tag.name==='Dining')!;
function fixture(bankOnly=false){
 const bank={id:1,accountId:1,timestamp:new Date('2026-01-01'),amount:new Prisma.Decimal(100),direction:'DEBIT',notes:'UPI Synthetic Merchant REF123',description:null,referenceId:null,transferGroup:null,reviewSource:'BANK',accountName:'Fixture',account:{nickname:'Fixture',product:{name:'Fixture'}},tagSelection:null,tag:null,hasTagOverride:false,auditLabel:null,paymentChannelOverride:null,paymentInstrument:null};
 const rows=[bank,{...bank,id:2,tagSelection:{tag:dining}},{...bank,id:3,transferGroup:'protected'}, {...bank,id:4,accountId:2,reviewSource:'CREDIT_CARD',notes:null,description:'Synthetic Merchant REF456'}];
 const query=vi.fn(async(query:Prisma.Sql|TemplateStringsArray)=>{
  const text='sql' in query?query.sql:query.join('');
  return text.includes('jsonb_agg')?[{tags,rules:[]}]:bankOnly?rows.filter(row=>row.reviewSource==='BANK'):rows;
 });
 const transaction=vi.fn(()=>{throw Error('A preview must not start a write transaction');});
 return {db:{$queryRaw:query,$transaction:transaction},query,transaction};
}
describe('narration performance contracts',()=>{
 it('loads the catalogue in one query and preserves UTC for timezone-free database JSON dates',async()=>{
  const {db,query}=fixture();const result=await tagCatalogRows(db as unknown as Parameters<typeof tagCatalogRows>[0],99);
  expect(query).toHaveBeenCalledTimes(1);expect(result.tags[0].createdAt).toBe(date+'Z');
 });
 it('loads the queue once and previews all sources without a write transaction or a second ledger scan',async()=>{
  const {db,query,transaction}=fixture();const queue=await narrationReview(db,99);
  expect(query).toHaveBeenCalledTimes(2);expect(queue.totalEntries).toBe(2);
  const group=queue.groups.find(group=>group.source==='BANK')!;query.mockClear();
  const preview=await changeNarrationReview(db,99,{action:'preview',source:'BANK',accountId:1,groupKey:group.key,phrase:'synthetic merchant',tagId:dining.id});
  expect(query).toHaveBeenCalledTimes(2);expect(transaction).not.toHaveBeenCalled();
  expect(preview).toMatchObject({matches:4,affected:2,overrides:1,protected:1,sources:{BANK:3,CREDIT_CARD:1}});
 });
 it('uses the same two-query read path for rule-editor previews and preserves overrides',async()=>{
  const {db,query,transaction}=fixture(true);
  const result=await previewRule(db,{phrase:'synthetic merchant',direction:'DEBIT',tagId:dining.id},99);
  expect(query).toHaveBeenCalledTimes(2);expect(transaction).not.toHaveBeenCalled();
  expect(result).toMatchObject({matches:3,affected:1,overrides:1,protected:1});
 });
});
