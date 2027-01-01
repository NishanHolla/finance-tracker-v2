import {describe,it,expect} from 'vitest';
import {sortExploreEntries} from '../lib/services/insights-explore';

const entries=[
 {id:1,date:'2026-01-01',amount:500},
 {id:2,date:'2026-03-01',amount:100},
 {id:3,date:'2026-02-01',amount:900},
 {id:4,date:'2026-02-15',amount:500},
];

describe('Explore entries sorting',()=>{
 it('sorts by newest and oldest dates',()=>{
  expect(sortExploreEntries(entries,'date-newest').map(entry=>entry.id)).toEqual([2,4,3,1]);
  expect(sortExploreEntries(entries,'date-oldest').map(entry=>entry.id)).toEqual([1,3,4,2]);
 });
 it('sorts by largest and smallest absolute amounts, using date as a tie-breaker',()=>{
  expect(sortExploreEntries(entries,'amount-highest').map(entry=>entry.id)).toEqual([3,4,1,2]);
  expect(sortExploreEntries(entries,'amount-lowest').map(entry=>entry.id)).toEqual([2,4,1,3]);
 });
});
