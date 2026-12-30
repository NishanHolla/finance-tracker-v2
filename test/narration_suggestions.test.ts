import {describe,it,expect} from 'vitest';
import {suggestedPhrase,phraseHasChangingReference} from '../lib/tags/suggestions';
import {normalizeNarration} from '../lib/tags/constants';
import {orderedRules,resolveTag} from '../lib/tags/resolve';
describe('stable narration rule suggestions',()=>{
 it('extracts an employer without payment references, routing codes or dates',()=>{
  const first='NEFT CR-HDFC0001234-EXAMPLE TECHNOLOGY PRIVATE LIMITED-REF123456789-01/04/2026';
  const second='NEFT CR-HDFC0001234-EXAMPLE TECHNOLOGY PRIVATE LIMITED-REF987654321-01/05/2026';
  expect(suggestedPhrase(first)).toBe('example technology private limited');
  expect(suggestedPhrase(second)).toBe(suggestedPhrase(first));
  expect(normalizeNarration(first)).toContain(suggestedPhrase(first));
 });
 it('keeps literal punctuation and word boundaries rather than inventing fuzzy aliases',()=>{
  const narration='UPI/123456/EXAMPLE & CO./payment';
  expect(suggestedPhrase(narration)).toBe('example & co');
  expect(normalizeNarration(narration)).toContain(suggestedPhrase(narration));
  expect(suggestedPhrase('UPI/123456')).toBe('');
 });
 it('warns about changing references and dates without prohibiting them',()=>{
  expect(phraseHasChangingReference('NEFT EXAMPLE 123456789')).toBe(true);
  expect(phraseHasChangingReference('Example 01/04')).toBe(true);
  expect(phraseHasChangingReference('Example Technology')).toBe(false);
 });
 it('a full narration matches only one reference; a stable phrase matches past and future credits while preserving overrides',()=>{
  const tag={id:1,name:'Salary',kind:'INCOME'};
  const first='NEFT CR-HDFC0001234-EXAMPLE TECHNOLOGY PRIVATE LIMITED-REF123456789';
  const makeRule=(phrase:string)=>orderedRules([{id:1,tag,enabled:true,direction:'CREDIT',normalizedPhrase:normalizeNarration(phrase),updatedAt:new Date()}]);
  const a={notes:first,direction:'CREDIT'},b={notes:first.replace('123456789','987654321'),direction:'CREDIT'};
  expect(resolveTag(b,makeRule(first)).tagId).toBeNull();
  const stable=makeRule(suggestedPhrase(first));
  expect(resolveTag(a,stable).tagId).toBe(1);expect(resolveTag(b,stable).tagId).toBe(1);
  expect(resolveTag({...b,tagSelection:{tag:null}},stable).tagSource).toBe('UNMARKED_EXCEPTION');
 });
});
