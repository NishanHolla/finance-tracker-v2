import {describe,it,expect} from 'vitest';
import {displayStatementName,statementPeriod,validateStatementAccount} from '../lib/services/statement-library';
describe('original statement metadata',()=>{
 it('preserves a friendly display name while rejecting oversized metadata',()=>{
  expect(displayStatementName('  Salary account — January  ')).toBe('Salary account — January');
  expect(displayStatementName('')).toBe('Statement');
  expect(displayStatementName('Bank\r\nJanuary')).toBe('Bank  January');
  expect(()=>displayStatementName('x'.repeat(151))).toThrow('150');
 });
 it('uses real calendar dates and does not claim a reversed statement period',()=>{
  expect(statementPeriod('','')).toEqual({periodStart:null,periodEnd:null});
  expect(statementPeriod('2026-01-01','2026-01-31').periodEnd?.toISOString()).toBe('2026-01-31T00:00:00.000Z');
  expect(()=>statementPeriod('2026-02-30','')).toThrow('valid');
  expect(()=>statementPeriod('2026-02-01','2026-01-01')).toThrow('follow');
 });
 it('rejects credit-card targets and accepts storage-only originals without an account',async()=>{
  const db={financialAccount:{findUnique:async()=>({id:1,isActive:true,product:{type:'CREDIT_CARD'}})}};
  await expect(validateStatementAccount(db,1,'BANK')).rejects.toThrow('credit-card');
  await expect(validateStatementAccount(db,null,'BANK')).resolves.toBeNull();
 });
 it('retains archived statements for closed bank accounts and rejects unknown account IDs',async()=>{
  const bank={financialAccount:{findUnique:async()=>({id:1,isActive:false,product:{type:'SAVINGS'}})}};
  expect((await validateStatementAccount(bank,1,'BANK'))?.isActive).toBe(false);
  await expect(validateStatementAccount({financialAccount:{findUnique:async()=>null}},1,'BANK')).rejects.toThrow('workspace');
 });
});
