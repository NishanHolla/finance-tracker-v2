import {describe,expect,it} from 'vitest';
import {transactionNote,transactionNoteFromBody} from '../lib/services/transaction-notes';

describe('transaction notes',()=>{
 it('trims saved notes and treats blank notes as cleared',()=>{
  expect(transactionNote('  Rent from April  \n')).toBe('Rent from April');
  expect(transactionNote(' \n ')).toBeNull();
  expect(transactionNote(null)).toBeNull();
 });

 it('rejects invalid values and notes over 2,000 characters',()=>{
  expect(()=>transactionNote(123)).toThrow('Enter a valid transaction note.');
  expect(()=>transactionNote('x'.repeat(2001))).toThrow('Enter a valid transaction note.');
 });

 it('requires a note field in the PATCH body',()=>{
  expect(transactionNoteFromBody({note:'Dinner'})).toBe('Dinner');
  expect(transactionNoteFromBody({note:''})).toBeNull();
  expect(()=>transactionNoteFromBody({})).toThrow('Enter a valid transaction note.');
  expect(()=>transactionNoteFromBody(null)).toThrow('Enter a valid transaction note.');
 });
});
